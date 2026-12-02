from __future__ import annotations

import asyncio
import secrets
import time
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlparse

import requests
import edge_tts

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from cerebro import responder, ApiError
from ficha import construir_sistema, nota_reaccion
from music_engine import music_engine
from music_queue import music_queue


app = FastAPI(title="HANA")

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"

# CORS
origins = [
    x.strip()
    for x in __import__("os").getenv("ALLOWED_ORIGINS", "*").split(",")
    if x.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins if origins != ["*"] else ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Flujos temporales en memoria.
# Se borran al reiniciar el servicio.
STREAMS = {}
STREAM_TTL = 60 * 60

ALLOWED_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
}


class ChatRequest(BaseModel):
    mensajes: list[dict] = Field(default_factory=list)
    nombre: str = ""


class ColaRequest(BaseModel):
    cancion: dict


class ValorRequest(BaseModel):
    valor: float


class BooleanRequest(BaseModel):
    valor: bool


def validar_fuente(url: str):
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()

        if parsed.scheme != "https" or host not in ALLOWED_HOSTS:
            raise ValueError

        return url

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Fuente no admitida."
        )


def limpiar_streams():
    ahora = time.time()

    vencidos = [
        token
        for token, item in STREAMS.items()
        if ahora - item["creado"] > STREAM_TTL
    ]

    for token in vencidos:
        STREAMS.pop(token, None)


def crear_stream(url: str, headers: dict):
    limpiar_streams()

    token = secrets.token_urlsafe(24)

    permitidos = {
        "User-Agent",
        "Referer",
        "Origin",
        "Accept",
        "Accept-Language",
    }

    headers_limpios = {
        k: v
        for k, v in headers.items()
        if k in permitidos and isinstance(v, str)
    }

    STREAMS[token] = {
        "url": url,
        "headers": headers_limpios,
        "creado": time.time(),
    }

    return token


@app.get("/")
def inicio():
    archivo = FRONTEND_DIR / "index.html"

    if not archivo.exists():
        raise HTTPException(404, "Frontend no encontrado.")

    return FileResponse(archivo)


@app.get("/salud")
def salud():
    return {
        "estado": "en línea",
        "nombre": "Hana",
        "musica": music_engine.estado(),
    }


@app.post("/chat")
async def chat(datos: ChatRequest):
    mensajes = datos.mensajes[-20:]

    if not mensajes or mensajes[-1].get("role") != "user":
        raise HTTPException(
            status_code=400,
            detail="El último mensaje debe ser del usuario."
        )

    sistema = construir_sistema(datos.nombre)

    nota = nota_reaccion(
        str(mensajes[-1].get("content", ""))
    )

    conversacion = [
        {"role": "system", "content": sistema + "\n" + nota}
    ] + mensajes

    try:
        respuesta = await asyncio.to_thread(
            responder,
            conversacion
        )

        return {"respuesta": respuesta}

    except ApiError as error:
        raise HTTPException(503, str(error))

    except Exception:
        raise HTTPException(
            500,
            "Hana tuvo un problema al procesar el mensaje."
        )


@app.post("/voz")
async def voz(request: Request):
    texto = (await request.body()).decode(
        "utf-8",
        errors="replace"
    ).strip()

    if not texto:
        raise HTTPException(400, "Texto vacío.")

    comunicacion = edge_tts.Communicate(
        texto,
        "es-CO-SalomeNeural",
        rate="+8%",
        pitch="+28Hz",
    )

    contenido = bytearray()

    async for fragmento in comunicacion.stream():
        if fragmento["type"] == "audio":
            contenido.extend(fragmento["data"])

    return StreamingResponse(
        iter([bytes(contenido)]),
        media_type="audio/mpeg"
    )


# ─────────────────────────────
# MÚSICA
# ─────────────────────────────

@app.get("/musica/estado")
def musica_estado():
    return {
        "motor": music_engine.estado(),
        "cola": music_queue.estado(),
    }


@app.get("/musica/buscar")
async def musica_buscar(
    q: str = Query(..., min_length=1, max_length=200),
    limite: int = Query(8, ge=1, le=15),
):
    resultados = await asyncio.to_thread(
        music_engine.buscar,
        q,
        limite
    )

    return {"resultados": resultados}


@app.post("/musica/cola")
def musica_agregar(datos: ColaRequest):
    cancion = datos.cancion

    fuente = cancion.get("fuente")

    if not fuente:
        raise HTTPException(400, "La canción no tiene fuente.")

    validar_fuente(fuente)

    music_queue.add(cancion)

    return {"ok": True, "cola": music_queue.estado()}


@app.get("/musica/cola")
def musica_ver_cola():
    return music_queue.estado()


@app.delete("/musica/cola/{indice}")
def musica_quitar(indice: int):
    try:
        music_queue.remove(indice)
        return {"ok": True, "cola": music_queue.estado()}
    except Exception:
        raise HTTPException(404, "Canción no encontrada.")


@app.post("/musica/siguiente")
async def musica_siguiente():
    cancion = music_queue.siguiente()

    if not cancion:
        raise HTTPException(404, "La cola está vacía.")

    try:
        fuente = validar_fuente(cancion["fuente"])

        datos = await music_engine.resolver(fuente)

        token = crear_stream(
            datos["audio_url"],
            datos.get("headers", {})
        )

        return {
            "cancion": cancion,
            "titulo": datos["titulo"],
            "stream": f"/musica/stream/{token}",
            "duracion": datos.get("duracion"),
        }

    except Exception as error:
        raise HTTPException(
            502,
            f"No se pudo preparar la reproducción: {type(error).__name__}"
        )


@app.post("/musica/anterior")
async def musica_anterior():
    cancion = music_queue.anterior()

    if not cancion:
        raise HTTPException(404, "No hay canción anterior.")

    try:
        datos = await music_engine.resolver(
            validar_fuente(cancion["fuente"])
        )

        token = crear_stream(
            datos["audio_url"],
            datos.get("headers", {})
        )

        return {
            "cancion": cancion,
            "titulo": datos["titulo"],
            "stream": f"/musica/stream/{token}",
            "duracion": datos.get("duracion"),
        }

    except Exception as error:
        raise HTTPException(
            502,
            f"No se pudo recuperar la canción: {type(error).__name__}"
        )


@app.get("/musica/stream/{token}")
def musica_stream(token: str, request: Request):
    limpiar_streams()

    item = STREAMS.get(token)

    if not item:
        raise HTTPException(404, "Flujo vencido o inexistente.")

    headers = dict(item["headers"])

    rango = request.headers.get("range")

    if rango:
        headers["Range"] = rango

    try:
        respuesta = requests.get(
            item["url"],
            headers=headers,
            stream=True,
            timeout=(10, 30),
            allow_redirects=True,
        )

        if respuesta.status_code not in (200, 206):
            respuesta.close()
            raise HTTPException(
                502,
                "La fuente no entregó el audio."
            )

        cabeceras = {}

        for nombre in (
            "Content-Type",
            "Content-Length",
            "Content-Range",
            "Accept-Ranges",
        ):
            valor = respuesta.headers.get(nombre)

            if valor:
                cabeceras[nombre] = valor

        cabeceras["Cache-Control"] = "no-store"

        def transmitir():
            try:
                for bloque in respuesta.iter_content(64 * 1024):
                    if bloque:
                        yield bloque
            finally:
                respuesta.close()

        return StreamingResponse(
            transmitir(),
            status_code=respuesta.status_code,
            media_type=respuesta.headers.get(
                "Content-Type",
                "audio/mpeg"
            ),
            headers=cabeceras,
        )

    except HTTPException:
        raise

    except requests.RequestException:
        raise HTTPException(502, "Error al recibir el audio.")


@app.post("/musica/autoplay")
def musica_autoplay(datos: BooleanRequest):
    music_queue.cambiar_autoplay(datos.valor)
    return {"ok": True, "cola": music_queue.estado()}


@app.post("/musica/repetir")
def musica_repetir(datos: BooleanRequest):
    music_queue.cambiar_repetir(datos.valor)
    return {"ok": True, "cola": music_queue.estado()}


@app.post("/musica/aleatorio")
def musica_aleatorio(datos: BooleanRequest):
    music_queue.cambiar_aleatorio(datos.valor)
    return {"ok": True, "cola": music_queue.estado()}


@app.post("/musica/volumen")
def musica_volumen(datos: ValorRequest):
    valor = max(0, min(1, datos.valor))
    music_queue.cambiar_volumen(valor)

    return {"ok": True, "volumen": valor}


# Servir archivos del frontend.
# Debe permanecer al final para no interceptar las rutas API.
if FRONTEND_DIR.exists():
    app.mount(
        "/",
        StaticFiles(directory=FRONTEND_DIR),
        name="frontend"
    )
