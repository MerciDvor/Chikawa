# Hana Web

Chat con Hana (cerebro de Jarvis: Groq → NVIDIA → OpenRouter) y voz con Edge TTS.

## Estructura
- `frontend/` → se publica en GitHub Pages (HTML, CSS, JS)
- `backend/`  → se despliega en Render/Railway/Replit (FastAPI)

## Probar el backend en local
    cd backend
    pip install -r requirements.txt
    export GROQ_API_KEY="gsk_..."
    uvicorn server:app --port 8000

## Despliegue del backend (Render)
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn server:app --host 0.0.0.0 --port $PORT`
- Variables: GROQ_API_KEY, NVIDIA_API_KEY, OPENROUTER_API_KEY, ALLOWED_ORIGINS

## Frontend
Edita `API_URL` en `frontend/app.js` con la URL de tu backend.
