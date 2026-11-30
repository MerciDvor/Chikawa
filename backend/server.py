"""Servidor de Hana: /chat (texto) y /voz (audio). Ejecutar: uvicorn server:app --host 0.0.0.0 --port $PORT"""
import os
import re
from typing import Literal

import edge_tts
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from cerebro import responder, ApiError
from ficha import construir_sistema, nota_reaccion

VOZ_EDGE = "es-CO-SalomeNeural"
TONO_EDGE = "+28Hz"
VELOCIDAD_EDGE = "+8%"
MAX_HISTORIAL = 20

app = FastAPI(title="Hana")
origenes = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origenes,
                   allow_methods=["*"], allow_headers=["*"])


class Mensaje(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class ChatIn(BaseModel):
    mensajes: list[Mensaje] = Field(min_length=1, max_length=60)
    nombre: str = Field(default="", max_length=30)


class VozIn(BaseModel):
    texto: str = Field(min_length=1, max_length=1500)


def limpiar(texto: str) -> str:
    texto = re.sub(r"```.*?```", " ", texto, flags=re.S)
    texto = re.sub(r"https?://\S+", " enlace ", texto)
    texto = re.sub(r"[*_`#>~|]", "", texto)
    return re.sub(r"\s+", " ", texto).strip()


@app.get("/salud")
def salud():
    return {"ok": True}


@app.post("/chat")
def chat(datos: ChatIn):
    historial = [m.model_dump() for m in datos.mensajes[-MAX_HISTORIAL:]]
    if historial[-1]["role"] != "user":
        raise HTTPException(400, "El último mensaje debe ser del usuario.")
    sistema = construir_sistema(datos.nombre) + nota_reaccion(historial[-1]["content"])
    try:
        texto = responder([{"role": "system", "content": sistema}] + historial)
    except ApiError as e:
        print("[ERROR /chat]", e, flush=True)
        raise HTTPException(502, "Hana no pudo responder ahora. Intenta de nuevo.")
    return {"respuesta": texto}


@app.post("/voz")
async def voz(datos: VozIn):
    texto = limpiar(datos.texto)[:600]
    if not texto:
        raise HTTPException(400, "Texto vacío.")
    audio = b""
    try:
        com = edge_tts.Communicate(texto, VOZ_EDGE, rate=VELOCIDAD_EDGE, pitch=TONO_EDGE)
        async for trozo in com.stream():
            if trozo["type"] == "audio":
                audio += trozo["data"]
    except Exception as e:
        print("[ERROR /voz]", e, flush=True)
        raise HTTPException(502, "No se pudo generar la voz.")
    if not audio:
        raise HTTPException(502, "No se pudo generar la voz.")
    return Response(content=audio, media_type="audio/mpeg")
