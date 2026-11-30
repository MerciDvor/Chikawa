// Marioneta de Hana: parpadeo, expresiones, boca con la voz y movimiento de cabeza.
// Si algo no queda alineado, ajusta las coordenadas OJOS / BX / BY (imagen de 800x800).
const Hana = (() => {
  const cv = document.getElementById("lienzo");
  const c = cv.getContext("2d");
  const img = new Image();
  const PIEL_OJO = "#f6c3ab", PIEL_BOCA = "#f9c9ae", LABIO = "#f2867f", BOCA = "#6b2630", LINEA = "#2a1519";
  const OJOS = [{ x: 314, y: 349, l: -1 }, { x: 482, y: 349, l: 1 }];
  const BX = 399, BY = 478;
  const EXP = {
    neutral:     { cierre: 0,   ceno: 0,    arco: 0, boca: "n", rubor: 0,  guino: 0 },
    feliz:       { cierre: .45, ceno: 0,    arco: 1, boca: "s", rubor: .7, guino: 0 },
    triste:      { cierre: .3,  ceno: -1,   arco: 0, boca: "f", rubor: 0,  guino: 0 },
    molesta:     { cierre: .3,  ceno: 1,    arco: 0, boca: "f", rubor: .2, guino: 0 },
    sorprendida: { cierre: 0,   ceno: 0,    arco: 0, boca: "o", rubor: 0,  guino: 0 },
    picara:      { cierre: 0,   ceno: 0,    arco: 0, boca: "p", rubor: .4, guino: 1 },
    pensando:    { cierre: .2,  ceno: -.4,  arco: 0, boca: "n", rubor: 0,  guino: 0 },
  };
  const cur = { cierre: 0, ceno: 0, arco: 0, rubor: 0, guino: 0 };
  let obj = EXP.neutral, ob = obj, estado = null, nivel = null, ap = 0, tilt = 0;
  let parpT = -9, proxParp = 2, tExp = null;

  function ojo(o, cierre) {
    const top = o.y - 36, W = 46, inn = -o.l, tilt2 = cur.ceno * 12;
    if (cierre < .04 && Math.abs(tilt2) < 1) return;
    const yi = Math.max(top - 6, Math.min(o.y + 36, top + cierre * 70 + tilt2));
    const yo = Math.max(top - 6, Math.min(o.y + 36, top + cierre * 70 - tilt2 * .7));
    const xi = o.x + inn * W, xo = o.x - inn * W;
    const mid = (yi + yo) / 2 + 2 * (cur.arco > .5 ? -9 : 7);
    c.save();
    c.beginPath(); c.ellipse(o.x, o.y - 2, 52, 40, 0, 0, 7); c.clip();
    c.fillStyle = PIEL_OJO;
    c.beginPath();
    c.moveTo(xo - inn * 12, top - 12); c.lineTo(xi + inn * 12, top - 12); c.lineTo(xi + inn * 12, yi);
    c.quadraticCurveTo((xi + xo) / 2, mid, xo - inn * 12, yo);
    c.closePath(); c.fill();
    c.strokeStyle = LINEA; c.lineWidth = 5; c.lineCap = "round";
    c.beginPath(); c.moveTo(xi, yi); c.quadraticCurveTo((xi + xo) / 2, mid, xo, yo); c.stroke();
    c.restore();
  }

  function boca() {
    const m = ob.boca, a = ap;
    if (m === "n" && a < .06) return;
    c.save();
    c.fillStyle = PIEL_BOCA;
    c.beginPath(); c.ellipse(BX, BY, 44, 22, 0, 0, 7); c.fill();   // tapa los labios originales
    c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = LABIO; c.lineWidth = 7;
    c.beginPath();
    if (a > .08 || m === "o") {
      const rx = m === "o" ? 12 + a * 4 : (m === "s" ? 30 : 24) + a * 8;
      const ry = m === "o" ? 15 + a * 8 : 3 + a * 20;
      c.ellipse(BX, BY + ry * .3, rx, ry, 0, 0, 7);
      c.fillStyle = BOCA; c.fill(); c.stroke();
    } else if (m === "s") { c.moveTo(BX - 30, BY - 3); c.quadraticCurveTo(BX, BY + 18, BX + 30, BY - 3); c.stroke(); }
    else if (m === "f") { c.moveTo(BX - 22, BY + 6); c.quadraticCurveTo(BX, BY - 10, BX + 22, BY + 6); c.stroke(); }
    else { c.moveTo(BX - 20, BY + 2); c.quadraticCurveTo(BX + 4, BY + 10, BX + 28, BY - 6); c.stroke(); }
    c.restore();
  }

  function rubor() {
    if (cur.rubor < .03) return;
    for (const x of [305, 490]) {
      const g = c.createRadialGradient(x, 413, 5, x, 413, 52);
      g.addColorStop(0, `rgba(235,105,115,${.5 * cur.rubor})`);
      g.addColorStop(1, "rgba(235,105,115,0)");
      c.fillStyle = g; c.fillRect(x - 60, 353, 120, 120);
    }
  }

  function frame(ms) {
    const t = ms / 1000;
    ob = (estado === "pensando" && obj === EXP.neutral) ? EXP.pensando : obj;
    for (const k in cur) cur[k] += ((ob[k] || 0) - cur[k]) * .15;
    if (t > proxParp) { parpT = t; proxParp = t + 2.5 + Math.random() * 3.5; }
    const d = t - parpT, parp = d >= 0 && d < .18 ? 1 - Math.abs(d / .09 - 1) : 0;
    const meta = nivel !== null ? nivel : (estado === "hablando" ? .65 * (.5 + .5 * Math.sin(t * 13) * Math.sin(t * 5.3)) : 0);
    ap += (meta - ap) * .5;
    const mueve = estado === "hablando" ? 1 : 0;
    tilt += ((Math.sin(t * .9) * .012 + (estado === "pensando" ? .04 : 0)) - tilt) * .08;
    const bob = Math.sin(t * 1.3) * 3 - mueve * Math.abs(Math.sin(t * 6)) * 3;
    c.clearRect(0, 0, 800, 800);
    c.save();
    c.translate(400, 800); c.rotate(tilt); c.scale(1 + Math.sin(t * 1.2) * .004, 1 + Math.sin(t * 1.2) * .006);
    c.translate(-400, -800 + bob);
    c.drawImage(img, 0, 0, 800, 800);
    c.globalCompositeOperation = "source-atop";   // lo dibujado nunca sale del personaje
    rubor();
    ojo(OJOS[0], Math.max(cur.cierre, parp));
    ojo(OJOS[1], Math.max(cur.cierre, parp, cur.guino));
    boca();
    c.restore();
    requestAnimationFrame(frame);
  }

  img.onload = () => requestAnimationFrame(frame);
  img.onerror = () => { cv.style.display = "none"; cv.parentNode.classList.add("sin-imagen"); };
  img.src = "assets/hana-avatar.webp";

  return {
    estado(s) { estado = s; },
    voz(n) { nivel = n; },
    expresion(n, ms = 6500) {
      obj = EXP[n] || EXP.neutral;
      clearTimeout(tExp);
      if (obj !== EXP.neutral) tExp = setTimeout(() => { obj = EXP.neutral; }, ms);
    },
  };
})();
