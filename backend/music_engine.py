from __future__ import annotations

import asyncio
import shutil
import tempfile
import time
from pathlib import Path

import yt_dlp


class HanaMusicEngine:
    """Motor de búsqueda y resolución musical de HANA."""

    def __init__(self):
        self.temp_dir = Path(tempfile.gettempdir()) / "hana_music"
        self.temp_dir.mkdir(parents=True, exist_ok=True)

        self.ffmpeg = shutil.which("ffmpeg")
        self.mpv = shutil.which("mpv")

    def estado(self):
        return {
            "yt_dlp": True,
            "ffmpeg": bool(self.ffmpeg),
            "mpv": bool(self.mpv),
        }

    def buscar(self, consulta: str, limite: int = 8):
        consulta = consulta.strip()

        if not consulta:
            return []

        limite = min(max(int(limite), 1), 15)

        opciones = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "noplaylist": True,
            "default_search": "ytsearch",
            "extract_flat": True,
            "socket_timeout": 20,
            "retries": 2,
        }

        try:
            with yt_dlp.YoutubeDL(opciones) as ydl:
                datos = ydl.extract_info(
                    f"ytsearch{limite}:{consulta}",
                    download=False,
                )

            if not datos:
                print("[HANA MUSIC SEARCH] YouTube no devolvió datos.", flush=True)
                return []

            resultados = []

            for item in datos.get("entries", []):
                if not item:
                    continue

                video_id = item.get("id")
                fuente = item.get("webpage_url")

                if not fuente and video_id:
                    fuente = f"https://www.youtube.com/watch?v={video_id}"

                resultados.append({
                    "id": video_id,
                    "titulo": item.get("title") or "Sin título",
                    "artista": (
                        item.get("artist")
                        or item.get("uploader")
                        or item.get("channel")
                        or "Desconocido"
                    ),
                    "duracion": item.get("duration"),
                    "miniatura": item.get("thumbnail"),
                    "fuente": fuente,
                })

            print(
                f"[HANA MUSIC SEARCH] Consulta: {consulta!r} | "
                f"Resultados: {len(resultados)}",
                flush=True,
            )

            return resultados

        except Exception as error:
            print(
                f"[HANA MUSIC SEARCH] {type(error).__name__}: {error}",
                flush=True,
            )
            return []

    async def resolver(self, url: str):
        if not isinstance(url, str) or not url.startswith("https://"):
            raise ValueError("Solo se admiten fuentes HTTPS.")

        opciones = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "format": "bestaudio/best",
            "noplaylist": True,
            "socket_timeout": 20,
            "retries": 2,
        }

        def extraer():
            with yt_dlp.YoutubeDL(opciones) as ydl:
                return ydl.extract_info(url, download=False)

        datos = await asyncio.to_thread(extraer)

        if not datos:
            raise RuntimeError("No se pudo obtener información del audio.")

        formatos = datos.get("requested_formats") or []
        formato = formatos[0] if formatos else datos

        audio_url = formato.get("url")

        if not audio_url:
            raise RuntimeError("No se encontró un flujo de audio.")

        return {
            "titulo": datos.get("title", "Sin título"),
            "duracion": datos.get("duration"),
            "audio_url": audio_url,
            "webpage_url": datos.get("webpage_url"),
            "extension": formato.get("ext"),
            "headers": datos.get("http_headers") or {},
        }

    def limpiar_temporales(self, max_age: int = 3600):
        ahora = time.time()
        eliminados = 0

        for archivo in self.temp_dir.iterdir():
            try:
                if ahora - archivo.stat().st_mtime > max_age:
                    if archivo.is_file():
                        archivo.unlink()
                        eliminados += 1
            except OSError as error:
                print(
                    f"[HANA MUSIC CLEANUP] {error}",
                    flush=True,
                )

        return eliminados


music_engine = HanaMusicEngine()
