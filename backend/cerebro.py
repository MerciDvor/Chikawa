"""Cerebro de IA con respaldo automático: Groq > NVIDIA > OpenRouter (de Jarvis)."""
import os
import time
import requests

ORDEN_IA = ["groq", "nvidia", "openrouter"]

GROQ_URL = "https://api.groq.com/openai/v1"
GROQ_MODELO = "openai/gpt-oss-120b"          # más rápido: "openai/gpt-oss-20b"
NVIDIA_URL = "https://integrate.api.nvidia.com/v1"
NVIDIA_MODELO = "nvidia/nemotron-3.5-lightning-30b-a3b"
OPENROUTER_URL = "https://openrouter.ai/api/v1"
OPENROUTER_MODELO = "google/gemini-2.5-flash"   # gratis: "meta-llama/llama-3.3-70b-instruct:free"

ESPERA_TRAS_429 = 60      # segundos que se salta un proveedor tras un límite de uso
ESPERA_TRAS_CLAVE = 600   # ...o tras un error de clave/créditos (401, 402, 403)
_FRIO = {}                # proveedor -> hasta cuándo se salta


class ApiError(Exception):
    def __init__(self, status, mensaje):
        super().__init__(f"[{status}] {mensaje}")
        self.status = status


def _clave(variable):
    return os.environ.get(variable, "").strip()


def _proveedores():
    todos = {
        "groq": ("Groq", GROQ_URL, _clave("GROQ_API_KEY"), GROQ_MODELO, {}),
        "nvidia": ("NVIDIA", NVIDIA_URL, _clave("NVIDIA_API_KEY"), NVIDIA_MODELO, {}),
        "openrouter": ("OpenRouter", OPENROUTER_URL, _clave("OPENROUTER_API_KEY"),
                       OPENROUTER_MODELO, {"X-Title": "Hana Web"}),
    }
    lista = [todos[n] for n in ORDEN_IA if todos[n][2]]
    ahora = time.time()
    libres = [p for p in lista if _FRIO.get(p[0], 0) <= ahora]
    frios = [p for p in lista if _FRIO.get(p[0], 0) > ahora]
    return libres + frios


def _llamar(url, clave, modelo, extra, mensajes, max_tokens, groq):
    payload = {"model": modelo, "messages": mensajes, "max_tokens": max_tokens,
               "temperature": 0.8}
    if groq:
        payload["reasoning_effort"] = "low"
    cabeceras = {"Authorization": f"Bearer {clave}"}
    cabeceras.update(extra)
    r = requests.post(f"{url}/chat/completions", json=payload,
                      headers=cabeceras, timeout=60)
    if r.status_code >= 400:
        try:
            msg = r.json()["error"]["message"]
        except Exception:
            msg = r.text[:200]
        raise ApiError(r.status_code, msg)
    return (r.json()["choices"][0]["message"].get("content") or "").strip()


def responder(mensajes, max_tokens=800):
    """mensajes: lista [{role, content}] (con el system primero). Devuelve texto."""
    provs = _proveedores()
    if not provs:
        raise ApiError(0, "No hay ninguna clave de IA configurada en el servidor.")
    ultimo = None
    for nombre, url, clave, modelo, extra in provs:
        try:
            texto = _llamar(url, clave, modelo, extra, mensajes, max_tokens, nombre == "Groq")
            if texto:
                return texto
        except (ApiError, requests.RequestException, KeyError, ValueError) as e:
            ultimo = e
            if isinstance(e, ApiError) and e.status in (401, 402, 403, 429):
                _FRIO[nombre] = time.time() + (ESPERA_TRAS_429 if e.status == 429 else ESPERA_TRAS_CLAVE)
            print(f"[IA] {nombre} falló ({e}); probando el siguiente...", flush=True)
    raise ultimo or ApiError(0, "Ningún proveedor respondió.")
