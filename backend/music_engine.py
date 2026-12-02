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

        opciones = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "noplaylist": True,
            "default_search": "ytsearch",
        }

        try:
            with yt_dlp.YoutubeDL(opciones) as ydl:
                datos = ydl.extract_info(
                    f"ytsearch{min(max(limite, 1), 15)}:{consulta}",
                    download=False,
                )

            resultados = []

            for item in datos.get("entries", []):
                if not item:
                    continue

                resultados.append({
                    "id": item.get("id"),
                    "titulo": item.get("title", "Sin título"),
                    "artista": item.get("artist")
                        or item.get("uploader", "Desconocido"),
                    "duracion": item.get("duration"),
                    "miniatura": item.get("thumbnail"),
                    "fuente": item.get("webpage_url"),
                })

            return resultados

                except Exception as error:
            print(
                f"[HANA MUSIC SEARCH] {type(error).__name__}: {error}",
                flush=True
            )
            return []

    async def resolver(self, url: str):
        if not url.startswith("https://"):
            raise ValueError("Solo se admiten fuentes HTTPS.")

        opciones = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "format": "bestaudio/best",
            "noplaylist": True,
        }

        def extraer():
            with yt_dlp.YoutubeDL(opciones) as ydl:
                return ydl.extract_info(url, download=False)

        datos = await asyncio.to_thread(extraer)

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
            except OSError:
                pass

        return eliminados


music_engine = HanaMusicEngine()
