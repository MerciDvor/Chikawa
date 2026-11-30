// ⚠️ Cambia esta URL por la de tu backend (Render, Railway, Replit...). Sin barra final.
const API_URL = "https://chikawa.onrender.com";

const chat = document.getElementById("chat");
const texto = document.getElementById("texto");
const enviar = document.getElementById("enviar");
const estado = document.getElementById("estado");
const btnVoz = document.getElementById("btnVoz");
const btnNombre = document.getElementById("btnNombre");
const escenario = document.getElementById("escenario");

let historial = [];
let nombre = "";
let vozActiva = false;
let audioActual = null;
let ctxAudio = null;
let rafVoz = null;
let animTimer = null;

// ── Animación del avatar ──
function estadoAvatar(est) {
  Hana.estado(est);
  escenario.classList.remove("pensando", "hablando");
  if (est) escenario.classList.add(est);
}

function expresionDe(t) {
  if (/😉|😏/.test(t)) return "picara";
  if (/😡|😠|🙄|molest|ofendid/i.test(t)) return "molesta";
  if (/😢|😭|😔|lo siento|triste/i.test(t)) return "triste";
  if (/😮|😱|😲|¡qué|vaya/i.test(t)) return "sorprendida";
  if (/😊|😄|😁|😆|🙂|😅|jaj/i.test(t)) return "feliz";
  return "neutral";
}

function hablarTemporizado(t) {
  estadoAvatar("hablando");
  clearTimeout(animTimer);
  const ms = Math.min(9000, Math.max(1200, t.length * 55));
  animTimer = setTimeout(() => estadoAvatar(null), ms);
}

function iniciarAudio() {
  try {
    if (!ctxAudio) ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (ctxAudio.state === "suspended") ctxAudio.resume();
  } catch (e) {}
}

// La boca del avatar sigue el volumen de la voz
function seguirVoz(audio) {
  try {
    if (!ctxAudio) return;
    const fuente = ctxAudio.createMediaElementSource(audio);
    const analizador = ctxAudio.createAnalyser();
    analizador.fftSize = 256;
    fuente.connect(analizador);
    analizador.connect(ctxAudio.destination);
    const datos = new Uint8Array(analizador.frequencyBinCount);
    const paso = () => {
      analizador.getByteFrequencyData(datos);
      let suma = 0;
      for (let i = 0; i < datos.length; i++) suma += datos[i];
      const nivel = Math.min(1, suma / datos.length / 90);
      Hana.voz(nivel);
      rafVoz = requestAnimationFrame(paso);
    };
    const parar = () => {
      cancelAnimationFrame(rafVoz);
      Hana.voz(null);
    };
    audio.addEventListener("play", () => { cancelAnimationFrame(rafVoz); paso(); });
    audio.addEventListener("ended", parar);
    audio.addEventListener("pause", parar);
  } catch (e) {}
}

// Guardado local (si el navegador lo bloquea, la app sigue funcionando)
function leer(clave, def) {
  try { const v = localStorage.getItem(clave); return v ? JSON.parse(v) : def; }
  catch (e) { return def; }
}
function guardar(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) {}
}

function pintar(rol, contenido, extra) {
  const d = document.createElement("div");
  d.className = "msg " + (rol === "user" ? "yo" : "hana") + (extra ? " " + extra : "");
  d.textContent = contenido;
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  return d;
}

async function hablar(t) {
  if (!vozActiva) { hablarTemporizado(t); return; }
  try {
    const r = await fetch(API_URL + "/voz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: t }),
    });
    if (!r.ok) throw new Error("voz " + r.status);
    const url = URL.createObjectURL(await r.blob());
    if (audioActual) audioActual.pause();
    const a = new Audio(url);
    audioActual = a;
    seguirVoz(a);
    a.addEventListener("play", () => { clearTimeout(animTimer); estadoAvatar("hablando"); });
    a.addEventListener("ended", () => estadoAvatar(null));
    a.play().catch(() => hablarTemporizado(t));
  } catch (e) {
    hablarTemporizado(t);
  }
}

async function mandar() {
  const t = texto.value.trim();
  if (!t) return;
  texto.value = "";
  enviar.disabled = true;
  iniciarAudio();
  estadoAvatar("pensando");
  pintar("user", t);
  historial.push({ role: "user", content: t });
  estado.textContent = "escribiendo…";
  try {
    const r = await fetch(API_URL + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensajes: historial.slice(-20), nombre: nombre }),
    });
    if (!r.ok) throw new Error("Error " + r.status);
    const datos = await r.json();
    historial.push({ role: "assistant", content: datos.respuesta });
    pintar("assistant", datos.respuesta);
    Hana.expresion(expresionDe(datos.respuesta));
    guardar("hana_historial", historial.slice(-40));
    hablar(datos.respuesta);
  } catch (e) {
    historial.pop();
    estadoAvatar(null);
    pintar("assistant", "No pude conectar con Hana. Revisa que el servidor esté encendido.", "error");
  } finally {
    estado.textContent = "en línea";
    enviar.disabled = false;
    texto.focus();
  }
}

btnVoz.addEventListener("click", () => {
  vozActiva = !vozActiva;
  btnVoz.textContent = vozActiva ? "🔊" : "🔇";
  if (!vozActiva) { if (audioActual) audioActual.pause(); estadoAvatar(null); }
});

btnNombre.addEventListener("click", () => {
  const n = prompt("¿Cómo quieres que te llame Hana?", nombre);
  if (n !== null) { nombre = n.trim().slice(0, 30); guardar("hana_nombre", nombre); }
});

texto.addEventListener("focus", () => escenario.classList.add("compacto"));
texto.addEventListener("blur", () => escenario.classList.remove("compacto"));
enviar.addEventListener("click", mandar);
texto.addEventListener("keydown", (e) => { if (e.key === "Enter") mandar(); });

// Inicio
nombre = leer("hana_nombre", "");
historial = leer("hana_historial", []);
if (historial.length) {
  historial.forEach((m) => pintar(m.role, m.content));
} else {
  pintar("assistant", "Hola. Soy Hana. ¿Qué cuentas?");
}