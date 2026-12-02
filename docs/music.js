/* HANA MUSIC ENGINE · Reproductor web */

(() => {
  "use strict";

  const API = "";
  const $ = (id) => document.getElementById(id);

  let audioContext = null;
  let decks = {};
  let deckActivo = "A";
  let colaActual = [];
  let cancionActual = null;
  let inicializado = false;

  let configuracion = {
    volumen: 0.8,
    graves: 0,
    medios: 0,
    agudos: 0,
    crossfader: 0
  };

  function crearInterfaz() {
    let contenedor = $("hanaMusic");

    if (!contenedor) {
      contenedor = document.createElement("section");
      contenedor.id = "hanaMusic";

      const chat = $("chat");
      if (chat) {
        chat.before(contenedor);
      } else {
        document.body.appendChild(contenedor);
      }
    }

    contenedor.innerHTML = `
      <div class="music-panel">
        <div class="music-heading">
          <div>
            <strong>HANA DJ</strong>
            <small id="musicStatus">Motor musical preparado</small>
          </div>
          <span class="music-indicator">● ONLINE</span>
        </div>

        <div class="music-search">
          <input id="musicSearch" maxlength="200"
                 placeholder="Buscar canción o artista...">
          <button id="musicSearchBtn">Buscar</button>
        </div>

        <div id="musicResults" class="music-results"></div>

        <div class="music-now">
          <small>REPRODUCIENDO</small>
          <strong id="musicTitle">Ninguna canción</strong>
          <span id="musicArtist">Selecciona una canción</span>
        </div>

        <div class="music-controls">
          <button id="musicPrev">⏮</button>
          <button id="musicPlay">▶</button>
          <button id="musicNext">⏭</button>
        </div>

        <div class="music-options">
          <button id="musicShuffle">Aleatorio: OFF</button>
          <button id="musicRepeat">Repetir: OFF</button>
          <button id="musicAutoplay">Autoplay: ON</button>
        </div>

        <div class="music-volume">
          <label>Volumen</label>
          <input id="musicVolume" type="range"
                 min="0" max="100" value="80">
        </div>

        <div class="music-dj">
          <strong>MEZCLADOR DJ</strong>

          <div class="dj-channels">
            <span>CANAL A</span>
            <span>CANAL B</span>
          </div>

          <label>Crossfader A / B</label>
          <input id="musicCrossfader" type="range"
                 min="0" max="100" value="0">

          <label>Graves</label>
          <input id="musicBass" type="range"
                 min="-12" max="12" value="0">

          <label>Medios</label>
          <input id="musicMid" type="range"
                 min="-12" max="12" value="0">

          <label>Agudos</label>
          <input id="musicTreble" type="range"
                 min="-12" max="12" value="0">
        </div>

        <div class="music-queue">
          <strong>LISTA DE REPRODUCCIÓN</strong>
          <div id="musicQueue">La cola está vacía.</div>
        </div>
      </div>
    `;

    return contenedor;
  }

  function estado(texto) {
    const elemento = $("musicStatus");
    if (elemento) elemento.textContent = texto;
  }

  async function api(ruta, opciones = {}) {
    const respuesta = await fetch(API + ruta, {
      ...opciones,
      headers: {
        "Content-Type": "application/json",
        ...(opciones.headers || {})
      }
    });

    if (!respuesta.ok) {
      let mensaje = "Error de comunicación con HANA.";

      try {
        const datos = await respuesta.json();
        mensaje = datos.detail || mensaje;
      } catch (_) {}

      throw new Error(mensaje);
    }

    return respuesta.json();
  }

  function prepararAudio() {
    if (audioContext) return;

    const AudioCtx = window.AudioContext ||
                     window.webkitAudioContext;

    if (!AudioCtx) {
      throw new Error("Este navegador no admite Web Audio.");
    }

    audioContext = new AudioCtx();

    for (const nombre of ["A", "B"]) {
      const audio = new Audio();
      audio.preload = "auto";
      audio.crossOrigin = "anonymous";

      const fuente = audioContext.createMediaElementSource(audio);

      const graves = audioContext.createBiquadFilter();
      graves.type = "lowshelf";
      graves.frequency.value = 250;

      const medios = audioContext.createBiquadFilter();
      medios.type = "peaking";
      medios.frequency.value = 1000;
      medios.Q.value = 1;

      const agudos = audioContext.createBiquadFilter();
      agudos.type = "highshelf";
      agudos.frequency.value = 4000;

      const ganancia = audioContext.createGain();

      fuente.connect(graves);
      graves.connect(medios);
      medios.connect(agudos);
      agudos.connect(ganancia);
      ganancia.connect(audioContext.destination);

      decks[nombre] = {
        audio,
        graves,
        medios,
        agudos,
        ganancia
      };

      audio.addEventListener("ended", () => {
        if (nombre === deckActivo) {
          siguienteAutomatico();
        }
      });
    }

    aplicarMezcla();
    aplicarEcualizador();
  }

  function aplicarMezcla() {
    if (!decks.A || !decks.B) return;

    const posicion = configuracion.crossfader / 100;
    const angulo = posicion * Math.PI / 2;

    const volumenA = Math.cos(angulo);
    const volumenB = Math.sin(angulo);

    decks.A.ganancia.gain.value =
      volumenA * configuracion.volumen;

    decks.B.ganancia.gain.value =
      volumenB * configuracion.volumen;
  }

  function aplicarEcualizador() {
    for (const nombre of ["A", "B"]) {
      if (!decks[nombre]) continue;

      decks[nombre].graves.gain.value = configuracion.graves;
      decks[nombre].medios.gain.value = configuracion.medios;
      decks[nombre].agudos.gain.value = configuracion.agudos;
    }
  }

  async function buscar(consulta) {
    if (!consulta.trim()) return;

    estado("Buscando música...");

    const datos = await api(
      "/musica/buscar?q=" + encodeURIComponent(consulta)
    );

    const resultados = $("musicResults");
    resultados.innerHTML = "";

    if (!datos.resultados.length) {
      resultados.textContent = "No se encontraron canciones.";
      estado("Búsqueda finalizada");
      return;
    }

    datos.resultados.forEach((cancion) => {
      const fila = document.createElement("div");
      fila.className = "music-result";

      const texto = document.createElement("span");
      texto.textContent =
        cancion.titulo + " — " + cancion.artista;

      const boton = document.createElement("button");
      boton.textContent = "＋";

      boton.addEventListener("click", async () => {
        try {
          await agregar(cancion);
          boton.textContent = "✓";
        } catch (error) {
          estado(error.message);
        }
      });

      fila.append(texto, boton);
      resultados.appendChild(fila);
    });

    estado(datos.resultados.length + " resultados encontrados");
  }

  async function agregar(cancion) {
    await api("/musica/cola", {
      method: "POST",
      body: JSON.stringify({ cancion })
    });

    await actualizarCola();
    estado("Añadida: " + cancion.titulo);

    if (!cancionActual) {
      await reproducirSiguiente();
    }
  }

  async function actualizarCola() {
    const datos = await api("/musica/cola");

    colaActual = datos.cola || [];

    const contenedor = $("musicQueue");
    contenedor.innerHTML = "";

    if (!colaActual.length) {
      contenedor.textContent = "La cola está vacía.";
      return;
    }

    colaActual.forEach((cancion, indice) => {
      const fila = document.createElement("div");
      fila.className = "music-queue-item";

      const titulo = document.createElement("span");
      titulo.textContent =
        (indice + 1) + ". " + cancion.titulo;

      const quitar = document.createElement("button");
      quitar.textContent = "×";

      quitar.addEventListener("click", async () => {
        try {
          await api("/musica/cola/" + indice, {
            method: "DELETE"
          });
          await actualizarCola();
        } catch (error) {
          estado(error.message);
        }
      });

      fila.append(titulo, quitar);
      contenedor.appendChild(fila);
    });
  }

  async function reproducirSiguiente() {
    prepararAudio();

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    estado("Preparando canción...");

    const datos = await api("/musica/siguiente", {
      method: "POST"
    });

    await cargarEnDeck(datos, deckActivo);

    cancionActual = datos.cancion;

    $("musicTitle").textContent =
      datos.titulo || datos.cancion.titulo;

    $("musicArtist").textContent =
      datos.cancion.artista || "HANA DJ";

    await decks[deckActivo].audio.play();

    $("musicPlay").textContent = "Ⅱ";

    estado("Reproduciendo");

    await actualizarCola();
  }

  async function cargarEnDeck(datos, nombre) {
    const deck = decks[nombre];

    deck.audio.pause();
    deck.audio.src = datos.stream;
    deck.audio.load();

    await new Promise((resolve, reject) => {
      const listo = () => {
        limpiar();
        resolve();
      };

      const error = () => {
        limpiar();
        reject(new Error("No se pudo cargar el audio."));
      };

      const limpiar = () => {
        deck.audio.removeEventListener("canplay", listo);
        deck.audio.removeEventListener("error", error);
      };

      deck.audio.addEventListener("canplay", listo, { once: true });
      deck.audio.addEventListener("error", error, { once: true });
    });
  }

  async function siguienteAutomatico() {
    const datos = await api("/musica/cola");

    if (!datos.autoplay) {
      estado("Canción terminada");
      $("musicPlay").textContent = "▶";
      return;
    }

    try {
      await reproducirSiguiente();
    } catch (error) {
      estado(error.message);
      $("musicPlay").textContent = "▶";
    }
  }

  async function anterior() {
    prepararAudio();

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    const datos = await api("/musica/anterior", {
      method: "POST"
    });

    await cargarEnDeck(datos, deckActivo);

    cancionActual = datos.cancion;

    $("musicTitle").textContent =
      datos.titulo || datos.cancion.titulo;

    $("musicArtist").textContent =
      datos.cancion.artista || "HANA DJ";

    await decks[deckActivo].audio.play();

    $("musicPlay").textContent = "Ⅱ";
    estado("Reproduciendo canción anterior");
  }

  async function alternarPausa() {
    prepararAudio();

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    const audio = decks[deckActivo].audio;

    if (audio.paused) {
      if (!audio.src) {
        await reproducirSiguiente();
        return;
      }

      await audio.play();
      $("musicPlay").textContent = "Ⅱ";
      estado("Reproduciendo");
    } else {
      audio.pause();
      $("musicPlay").textContent = "▶";
      estado("En pausa");
    }
  }

  async function cambiarModo(ruta, boton, nombre) {
    const datos = await api("/musica/cola");

    const valor = !datos[nombre];

    await api(ruta, {
      method: "POST",
      body: JSON.stringify({ valor })
    });

    boton.textContent =
      nombre + ": " + (valor ? "ON" : "OFF");

    await actualizarCola();
  }

  function conectarControles() {
    $("musicSearchBtn").addEventListener("click", () => {
      buscar($("musicSearch").value)
        .catch(error => estado(error.message));
    });

    $("musicSearch").addEventListener("keydown", (evento) => {
      if (evento.key === "Enter") {
        buscar($("musicSearch").value)
          .catch(error => estado(error.message));
      }
    });

    $("musicPlay").addEventListener("click", () => {
      alternarPausa().catch(error => estado(error.message));
    });

    $("musicNext").addEventListener("click", () => {
      reproducirSiguiente().catch(error => estado(error.message));
    });

    $("musicPrev").addEventListener("click", () => {
      anterior().catch(error => estado(error.message));
    });

    $("musicAutoplay").addEventListener("click", () => {
      cambiarModo(
        "/musica/autoplay",
        $("musicAutoplay"),
        "autoplay"
      ).catch(error => estado(error.message));
    });

    $("musicRepeat").addEventListener("click", () => {
      cambiarModo(
        "/musica/repetir",
        $("musicRepeat"),
        "repetir"
      ).catch(error => estado(error.message));
    });

    $("musicShuffle").addEventListener("click", () => {
      cambiarModo(
        "/musica/aleatorio",
        $("musicShuffle"),
        "aleatorio"
      ).catch(error => estado(error.message));
    });

    $("musicVolume").addEventListener("input", (evento) => {
      configuracion.volumen =
        Number(evento.target.value) / 100;

      if (decks.A) aplicarMezcla();

      api("/musica/volumen", {
        method: "POST",
        body: JSON.stringify({
          valor: configuracion.volumen
        })
      }).catch(error => estado(error.message));
    });

    $("musicCrossfader").addEventListener("input", (evento) => {
      configuracion.crossfader =
        Number(evento.target.value);

      if (decks.A) aplicarMezcla();
    });

    for (const [id, propiedad] of [
      ["musicBass", "graves"],
      ["musicMid", "medios"],
      ["musicTreble", "agudos"]
    ]) {
      $(id).addEventListener("input", (evento) => {
        configuracion[propiedad] =
          Number(evento.target.value);

        if (decks.A) aplicarEcualizador();
      });
    }
  }

  async function iniciar() {
    if (inicializado) return;
    inicializado = true;

    crearInterfaz();
    conectarControles();

    try {
      await actualizarCola();

      const datos = await api("/musica/cola");

      $("musicAutoplay").textContent =
        "autoplay: " + (datos.autoplay ? "ON" : "OFF");

      $("musicRepeat").textContent =
        "repetir: " + (datos.repetir ? "ON" : "OFF");

      $("musicShuffle").textContent =
        "aleatorio: " + (datos.aleatorio ? "ON" : "OFF");

      estado("HANA DJ preparado");
    } catch (error) {
      estado("No se pudo conectar con el servidor musical");
    }
  }

  window.HanaMusic = {
    iniciar,
    buscar,
    agregar,
    reproducir: reproducirSiguiente,
    pausa: alternarPausa,
    siguiente: reproducirSiguiente,
    anterior
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
