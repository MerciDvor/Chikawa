// ⚠️ Cambia esta URL por la de tu backend (Render, Railway, Replit...). Sin barra final.
const API_URL = "https://chikawa.onrender.com";

const chat = document.getElementById("chat");
const texto = document.getElementById("texto");
const enviar = document.getElementById("enviar");
const estado = document.getElementById("estado");
const btnVoz = document.getElementById("btnVoz");
const btnNombre = document.getElementById("btnNombre");

let historial = [];
let nombre = "";
let vozActiva = false;
let audioActual = null;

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
  if (!vozActiva) return;
  try {
    const r = await fetch(API_URL + "/voz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: t }),
    });
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    if (audioActual) audioActual.pause();
    audioActual = new Audio(url);
    audioActual.play().catch(() => {});
  } catch (e) {}
}

async function mandar() {
  const t = texto.value.trim();
  if (!t) return;
  texto.value = "";
  enviar.disabled = true;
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
    guardar("hana_historial", historial.slice(-40));
    hablar(datos.respuesta);
  } catch (e) {
    historial.pop();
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
  if (!vozActiva && audioActual) audioActual.pause();
});

btnNombre.addEventListener("click", () => {
  const n = prompt("¿Cómo quieres que te llame Hana?", nombre);
  if (n !== null) { nombre = n.trim().slice(0, 30); guardar("hana_nombre", nombre); }
});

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
