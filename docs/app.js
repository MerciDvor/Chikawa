/* HANA · INTERFAZ PRINCIPAL
   Chat, memoria local, voz y sincronización del avatar.
*/

"use strict";

// Backend y frontend alojados en el mismo servicio.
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
let urlAudioActual = null;

// ─────────────────────────────
// AVATAR
// ─────────────────────────────

function estadoAvatar(est) {
  if (window.Hana) {
    Hana.estado(est || "neutral");
  }

  if (escenario) {
    escenario.classList.remove(
      "pensando",
      "hablando",
      "feliz",
      "triste"
    );

    if (est) escenario.classList.add(est);
  }
}

function expresionDe(t) {
  if (/😉|😏/.test(t)) return "feliz";
  if (/😡|😠|🙄|molest|ofendid/i.test(t)) return "seria";
  if (/😢|😭|😔|lo siento|triste/i.test(t)) return "triste";
  if (/😮|😱|😲|¡qué|vaya/i.test(t)) return "sorprendida";
  if (/😊|😄|😁|😆|🙂|😅|jaj/i.test(t)) return "feliz";
  if (/creo que|déjame pensar|interesante/i.test(t)) return "pensando";

  return "neutral";
}

function hablarTemporizado(t) {
  estadoAvatar("hablando");

  clearTimeout(animTimer);

  const ms = Math.min(
    9000,
    Math.max(1200, t.length * 55)
  );

  animTimer = setTimeout(() => {
    estadoAvatar(null);
  }, ms);
}

// ─────────────────────────────
// AUDIO
// ─────────────────────────────

function iniciarAudio() {
  try {
    if (!ctxAudio) {
      const AudioContext =
        window.AudioContext ||
        window.webkitAudioContext;

      if (!AudioContext) return null;

      ctxAudio = new AudioContext();
    }

    if (ctxAudio.state === "suspended") {
      ctxAudio.resume().catch(() => {});
    }

    return ctxAudio;

  } catch (error) {
    console.warn("[HANA AUDIO]", error);
    return null;
  }
}

function detenerSincronizacion() {
  if (rafVoz !== null) {
    cancelAnimationFrame(rafVoz);
    rafVoz = null;
  }

  if (window.Hana) {
    Hana.detenerVoz();
  }
}

function seguirVoz(audio) {
  try {
    const contexto = iniciarAudio();

    if (!contexto) return;

    const fuente = contexto.createMediaElementSource(audio);
    const analizador = contexto.createAnalyser();

    analizador.fftSize = 256;
    analizador.smoothingTimeConstant = 0.65;

    fuente.connect(analizador);
    analizador.connect(contexto.destination);

    const datos = new Uint8Array(
      analizador.frequencyBinCount
    );

    let activo = false;

    function paso() {
      if (!activo || audio.paused || audio.ended) {
        return;
      }

      analizador.getByteFrequencyData(datos);

      let suma = 0;

      for (let i = 0; i < datos.length; i++) {
        suma += datos[i];
      }

      const promedio = suma / datos.length;

      const nivel = Math.min(
        1,
        Math.max(0, promedio / 95)
      );

      if (window.Hana) {
        Hana.voz(nivel);
      }

      rafVoz = requestAnimationFrame(paso);
    }

    audio.addEventListener("play", () => {
      detenerSincronizacion();
      activo = true;
      paso();
    });

    const parar = () => {
      activo = false;
      detenerSincronizacion();
    };

    audio.addEventListener("pause", parar);
    audio.addEventListener("ended", parar);
    audio.addEventListener("error", parar);

  } catch (error) {
    console.warn("[HANA LIPSYNC]", error);
  }
}

function liberarAudio() {
  detenerSincronizacion();

  if (audioActual) {
    audioActual.pause();
    audioActual.removeAttribute("src");
    audioActual.load();
    audioActual = null;
  }

  if (urlAudioActual) {
    URL.revokeObjectURL(urlAudioActual);
    urlAudioActual = null;
  }
}

// ─────────────────────────────
// ALMACENAMIENTO LOCAL
// ─────────────────────────────

function leer(clave, defecto) {
  try {
    const valor = localStorage.getItem(clave);

    return valor
      ? JSON.parse(valor)
      : defecto;

  } catch (error) {
    return defecto;
  }
}

function guardar(clave, valor) {
  try {
    localStorage.setItem(
      clave,
      JSON.stringify(valor)
    );
  } catch (error) {
    console.warn("[HANA STORAGE]", error);
  }
}

// ─────────────────────────────
// CHAT
// ─────────────────────────────

function pintar(rol, contenido, extra) {
  const elemento = document.createElement("div");

  elemento.className =
    "msg " +
    (rol === "user" ? "yo" : "hana") +
    (extra ? " " + extra : "");

  elemento.textContent = contenido;

  chat.appendChild(elemento);
  chat.scrollTop = chat.scrollHeight;

  return elemento;
}

async function hablar(t) {
  if (!vozActiva) {
    hablarTemporizado(t);
    return;
  }

  try {
    const respuesta = await fetch(API_URL + "/voz", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain; charset=utf-8"
      },
      body: t
    });

    if (!respuesta.ok) {
      throw new Error("Error de voz: " + respuesta.status);
    }

    const blob = await respuesta.blob();

    liberarAudio();

    urlAudioActual = URL.createObjectURL(blob);

    const audio = new Audio(urlAudioActual);

    audio.preload = "auto";
    audioActual = audio;

    seguirVoz(audio);

    audio.addEventListener("play", () => {
      clearTimeout(animTimer);
      estadoAvatar("hablando");
    });

    audio.addEventListener("ended", () => {
      estadoAvatar(null);
      liberarAudio();
    });

    audio.addEventListener("error", () => {
      estadoAvatar(null);
      liberarAudio();
    });

    await audio.play();

  } catch (error) {
    console.warn("[HANA VOZ]", error);
    liberarAudio();
    hablarTemporizado(t);
  }
}

// ─────────────────────────────
// CONVERSACIÓN
// ─────────────────────────────

async function mandar() {
  const t = texto.value.trim();

  if (!t || enviar.disabled) return;

  texto.value = "";
  enviar.disabled = true;

  iniciarAudio();

  estadoAvatar("pensando");
  pintar("user", t);

  historial.push({
    role: "user",
    content: t
  });

  estado.textContent = "pensando…";

  try {
    const respuesta = await fetch(API_URL + "/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        mensajes: historial.slice(-20),
        nombre: nombre
      })
    });

    if (!respuesta.ok) {
      throw new Error("Error HTTP " + respuesta.status);
    }

    const datos = await respuesta.json();

    if (!datos.respuesta) {
      throw new Error("Hana no devolvió una respuesta.");
    }

    historial.push({
      role: "assistant",
      content: datos.respuesta
    });

    pintar("assistant", datos.respuesta);

    if (window.Hana) {
      Hana.expresion(
        expresionDe(datos.respuesta)
      );
    }

    guardar(
      "hana_historial",
      historial.slice(-40)
    );

    estado.textContent = "en línea";

    await hablar(datos.respuesta);

  } catch (error) {
    console.error("[HANA CHAT]", error);

    historial.pop();

    estadoAvatar(null);

    pintar(
      "assistant",
      "No pude conectar con Hana. Comprueba que el servidor esté disponible.",
      "error"
    );

  } finally {
    estado.textContent = "en línea";
    enviar.disabled = false;
    texto.focus();
  }
}

// ─────────────────────────────
// CONTROLES
// ─────────────────────────────

btnVoz.addEventListener("click", () => {
  vozActiva = !vozActiva;

  btnVoz.textContent = vozActiva
    ? "🔊"
    : "🔇";

  if (!vozActiva) {
    liberarAudio();
    estadoAvatar(null);
  } else {
    iniciarAudio();
  }
});

btnNombre.addEventListener("click", () => {
  const nuevoNombre = prompt(
    "¿Cómo quieres que te llame Hana?",
    nombre
  );

  if (nuevoNombre !== null) {
    nombre = nuevoNombre.trim().slice(0, 30);
    guardar("hana_nombre", nombre);
  }
});

texto.addEventListener("focus", () => {
  escenario.classList.add("compacto");
});

texto.addEventListener("blur", () => {
  escenario.classList.remove("compacto");
});

enviar.addEventListener("click", mandar);

texto.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") {
    mandar();
  }
});

// ─────────────────────────────
// INICIALIZACIÓN
// ─────────────────────────────

nombre = leer("hana_nombre", "");

historial = leer("hana_historial", []);

if (!Array.isArray(historial)) {
  historial = [];
}

historial = historial.filter((mensaje) => {
  return (
    mensaje &&
    ["user", "assistant"].includes(mensaje.role) &&
    typeof mensaje.content === "string"
  );
});

if (historial.length) {
  historial.forEach((mensaje) => {
    pintar(mensaje.role, mensaje.content);
  });
} else {
  pintar(
    "assistant",
    "Hola. Soy Hana. ¿Qué cuentas?"
  );
}

console.log("[HANA] Interfaz inicializada.");
