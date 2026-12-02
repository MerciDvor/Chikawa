from __future__ import annotations

import random
import threading
from collections import deque


class HanaMusicQueue:
    """Cola musical de HANA con historial y controles de reproducción."""

    def __init__(self):
        self._lock = threading.RLock()

        self.cola = deque()
        self.historial = deque(maxlen=50)
        self.actual = None

        self.autoplay = True
        self.repetir = False
        self.aleatorio = False
        self.volumen = 0.8
        self.canal_activo = "A"

    def add(self, cancion: dict):
        if not isinstance(cancion, dict):
            raise ValueError("Canción inválida.")

        if not cancion.get("fuente"):
            raise ValueError("La canción no tiene fuente.")

        with self._lock:
            self.cola.append(dict(cancion))

        return True

    def add_various(self, canciones: list):
        agregadas = 0

        for cancion in canciones:
            try:
                self.add(cancion)
                agregadas += 1
            except (ValueError, TypeError):
                continue

        return agregadas

    def siguiente(self):
        with self._lock:
            if self.repetir and self.actual:
                return dict(self.actual)

            if not self.cola:
                return None

            if self.actual:
                self.historial.append(dict(self.actual))

            if self.aleatorio and len(self.cola) > 1:
                indice = random.randrange(len(self.cola))
                canciones = list(self.cola)
                nueva = canciones.pop(indice)
                self.cola = deque(canciones)
            else:
                nueva = self.cola.popleft()

            self.actual = nueva
            return dict(nueva)

    def anterior(self):
        with self._lock:
            if not self.historial:
                return None

            if self.actual:
                self.cola.appendleft(dict(self.actual))

            self.actual = self.historial.pop()
            return dict(self.actual)

    def remove(self, indice: int):
        with self._lock:
            canciones = list(self.cola)

            if indice < 0 or indice >= len(canciones):
                raise IndexError("Índice fuera de la cola.")

            eliminada = canciones.pop(indice)
            self.cola = deque(canciones)

            return eliminada

    def clear(self):
        with self._lock:
            self.cola.clear()
            self.historial.clear()
            self.actual = None

    def cambiar_autoplay(self, valor: bool):
        with self._lock:
            self.autoplay = bool(valor)

    def cambiar_repetir(self, valor: bool):
        with self._lock:
            self.repetir = bool(valor)

    def cambiar_aleatorio(self, valor: bool):
        with self._lock:
            self.aleatorio = bool(valor)

    def cambiar_volumen(self, valor: float):
        with self._lock:
            self.volumen = max(0.0, min(1.0, float(valor)))

    def cambiar_canal(self, canal: str):
        canal = str(canal).upper()

        if canal not in ("A", "B"):
            raise ValueError("Canal no válido.")

        with self._lock:
            self.canal_activo = canal

    def estado(self):
        with self._lock:
            return {
                "actual": dict(self.actual) if self.actual else None,
                "cola": [dict(c) for c in self.cola],
                "historial": list(self.historial),
                "cantidad": len(self.cola),
                "autoplay": self.autoplay,
                "repetir": self.repetir,
                "aleatorio": self.aleatorio,
                "volumen": self.volumen,
                "canal_activo": self.canal_activo,
            }


music_queue = HanaMusicQueue()
