// puntos-fondo.js — los puntos de muestra del fondo sobre la vista previa de Editar (H3).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Los puntos son fracciones [x, y] del ancho y el alto de la foto, desde arriba a la izquierda
// (como los pide «subsky -points=», parche 0017). Con lápiz, dedo o ratón:
//   - tocar un sitio libre pone un punto; arrastrar uno lo mueve; tocarlo lo quita;
//   - con el botón del lápiz (o el del borrador, o el derecho del ratón) se borra al pasar;
//   - el lápiz (o el ratón) sin tocar ya enseña la lupa: la foto ampliada bajo la punta, con el
//     cuadrado que Siril va a medir. Con el dedo sale al tocar;
//   - con el lápiz cerca, los dedos no cuentan (la palma apoyada).
// Arriba, las cuentas, sin DOM, para probarlas en Node; abajo, la capa.

export const MAX_PUNTOS = 100;
export const LADO_MUESTRA = 25;      // px que mide Siril (SAMPLE_SIZE)
const RADIO = { pen: 14, mouse: 12, touch: 24 };   // px alrededor de un punto que cuentan como tocarlo
const MOVIDO = { pen: 4, mouse: 4, touch: 8 };     // px a partir de los que es arrastrar y no tocar
export const PALMA_MS = 700;                // tras ver el lápiz, los dedos no cuentan este tiempo
export const LUPA = { lado: 132, aumento: 4, separacion: 28 };

/** Dónde queda una imagen de w×h dentro de una caja (object-fit: contain): {x, y, w, h}. */
export function rectImagen(cajaW, cajaH, w, h) {
  if (!(cajaW > 0 && cajaH > 0 && w > 0 && h > 0)) return { x: 0, y: 0, w: 0, h: 0 };
  const k = Math.min(cajaW / w, cajaH / h);
  return { x: (cajaW - w * k) / 2, y: (cajaH - h * k) / 2, w: w * k, h: h * k };
}

const redondo = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1e4) / 1e4;

/** Un sitio de la caja, en px, como fracción de la imagen; null si cae fuera (salvo sujetar). */
export function aFraccion(rect, x, y, sujetar = false) {
  if (!rect.w || !rect.h) return null;
  const fx = (x - rect.x) / rect.w, fy = (y - rect.y) / rect.h;
  if (!sujetar && (fx < 0 || fx > 1 || fy < 0 || fy > 1)) return null;
  return [redondo(fx), redondo(fy)];
}

/** Índice del punto más cercano a (x, y) a menos de radio px, o -1. */
export function puntoEn(puntos, rect, x, y, radio) {
  let mejor = -1, d = radio;
  puntos.forEach(([fx, fy], i) => {
    const e = Math.hypot(rect.x + fx * rect.w - x, rect.y + fy * rect.h - y);
    if (e <= d) { mejor = i; d = e; }
  });
  return mejor;
}

/** Esquina de la lupa, en px de la ventana: arriba a la izquierda de la punta, para que ni la
 *  mano ni el lápiz la tapen; si no cabe, al otro lado. Siempre entera en la ventana. */
export function sitioLupa(x, y, ancho, alto, { lado, separacion } = LUPA) {
  let lx = x - lado - separacion, ly = y - lado - separacion;
  if (lx < 4) lx = x + separacion;
  if (ly < 4) ly = y + separacion;
  return [Math.max(4, Math.min(lx, ancho - lado - 4)), Math.max(4, Math.min(ly, alto - lado - 4))];
}

/** Doce puntos repartidos (4×3), para empezar y quitar los que caigan sobre un objeto. */
export function repartir() {
  return [0.1, 0.5, 0.9].flatMap((y) => [0.08, 0.36, 0.64, 0.92].map((x) => [x, y]));
}

/** Lo que venga de edicion.json, limpio: solo pares de números entre 0 y 1. */
export function puntosValidos(lista) {
  return (Array.isArray(lista) ? lista : [])
    .filter((p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
    .slice(0, MAX_PUNTOS).map(([x, y]) => [redondo(x), redondo(y)]);
}

/**
 * Dibuja la lupa (un <canvas>) para un puntero en ev, con la foto ampliada alrededor de f (su
 * sitio en fracciones; null la esconde) y en el centro lo que pinte marca(g, k, dpr, n): k, px del
 * lienzo por px de la foto. Lo usan los puntos y el pincel (mascara.js).
 */
export function dibujarLupa({ lupa, img, ev, f, r, aumento = LUPA.aumento, marca }) {
  if (!f || !img.naturalWidth || !r.w) { lupa.hidden = true; return; }
  const { lado } = LUPA;
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  if (lupa.width !== Math.round(lado * dpr)) lupa.width = lupa.height = Math.round(lado * dpr);
  const [lx, ly] = sitioLupa(ev.clientX, ev.clientY, innerWidth, innerHeight);
  Object.assign(lupa.style, { left: `${lx}px`, top: `${ly}px` });
  lupa.hidden = false;
  // px de la vista previa que entran en la lupa: aumento sobre lo que se ve en pantalla
  const k = lupa.width / (lado / aumento * (img.naturalWidth / r.w));
  const [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
  const g = lupa.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, lupa.width, lupa.height);
  g.imageSmoothingEnabled = k < 3;
  const caja = [lupa.width / 2 - f[0] * w, lupa.height / 2 - f[1] * h, w, h];
  g.drawImage(img, ...caja);
  g.lineWidth = 1.5 * dpr;
  g.strokeStyle = getComputedStyle(lupa).borderTopColor;
  marca(g, k, caja);
}

/**
 * La capa sobre la vista previa. capa: el elemento encima de img (los dos, en la misma caja);
 * lupa: un <canvas>. leer() → los puntos; cambiar(puntos) al terminar cada gesto.
 * → {pintar({activa, dim})}: activa: se ven y se tocan; dim: [ancho, alto] de la imagen.
 */
export function capaPuntos({ capa, img, lupa, leer, cambiar }) {
  let dim = [0, 0];
  let activa = false;
  let puntos = [];
  let gesto = null;        // {id, tipo, i, x0, y0, movido, nuevo, borrar, cambio}
  let ultimoLapiz = -Infinity;
  const rect = () => rectImagen(capa.clientWidth, capa.clientHeight, ...dim);
  const local = (ev) => { const r = capa.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };

  function dibujar() {
    const r = rect();
    while (capa.children.length > puntos.length) capa.lastChild.remove();
    while (capa.children.length < puntos.length) capa.append(Object.assign(document.createElement('span'), { className: 'punto-fondo' }));
    puntos.forEach(([x, y], i) => {
      const s = capa.children[i];
      s.style.left = `${(r.x + x * r.w).toFixed(1)}px`;
      s.style.top = `${(r.y + y * r.h).toFixed(1)}px`;
      s.classList.toggle('cogido', gesto?.i === i);
    });
  }

  function ampliar(ev) {
    const [x, y] = local(ev);
    const r = rect();
    // el cuadrado que mide Siril
    dibujarLupa({ lupa, img, ev, f: aFraccion(r, x, y, Boolean(gesto)), r,
      marca: (g, k) => { const q = LADO_MUESTRA * k; g.strokeRect(lupa.width / 2 - q / 2, lupa.height / 2 - q / 2, q, q); } });
  }

  const borra = (ev) => (ev.buttons & (2 | 32)) !== 0;
  function quitarEn(ev, tipo) {
    const i = puntoEn(puntos, rect(), ...local(ev), RADIO[tipo]);
    if (i < 0) return;
    puntos.splice(i, 1);
    gesto.cambio = true;
    dibujar();
  }

  capa.addEventListener('pointerdown', (ev) => {
    const tipo = RADIO[ev.pointerType] ? ev.pointerType : 'mouse';
    if (tipo === 'pen') ultimoLapiz = ev.timeStamp;
    if (!activa || gesto || (tipo === 'touch' && ev.timeStamp - ultimoLapiz < PALMA_MS)) return;
    const [x, y] = local(ev);
    const i = puntoEn(puntos, rect(), x, y, RADIO[tipo]);
    gesto = { id: ev.pointerId, tipo, i: -1, x0: x, y0: y, movido: false, nuevo: false, borrar: borra(ev), cambio: false };
    if (gesto.borrar) quitarEn(ev, tipo);
    else if (i >= 0) gesto.i = i;
    else {
      const f = aFraccion(rect(), x, y);
      if (!f || puntos.length >= MAX_PUNTOS) { gesto = null; return; }
      puntos.push(f);
      Object.assign(gesto, { i: puntos.length - 1, nuevo: true, cambio: true });
    }
    capa.setPointerCapture(ev.pointerId);
    ev.preventDefault();
    dibujar();
    ampliar(ev);
  });
  capa.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'pen') ultimoLapiz = ev.timeStamp;
    if (!activa) return;
    if (!gesto) {
      if (ev.pointerType !== 'touch') ampliar(ev);   // el lápiz en el aire, o el ratón
      return;
    }
    if (ev.pointerId !== gesto.id) return;
    const [x, y] = local(ev);
    if (gesto.borrar) quitarEn(ev, gesto.tipo);
    else {
      if (Math.hypot(x - gesto.x0, y - gesto.y0) > MOVIDO[gesto.tipo]) gesto.movido = true;
      if (gesto.movido) {
        puntos[gesto.i] = aFraccion(rect(), x, y, true);
        gesto.cambio = true;
        dibujar();
      }
    }
    ampliar(ev);
  });
  function soltar(ev) {
    if (!gesto || ev.pointerId !== gesto.id) return;
    const g = gesto;
    gesto = null;
    lupa.hidden = true;
    if (ev.type !== 'pointerup') { puntos = leer().map((p) => [...p]); dibujar(); return; }   // cancelado: como estaba
    if (!g.borrar && !g.nuevo && !g.movido) { puntos.splice(g.i, 1); g.cambio = true; }       // tocar un punto lo quita
    dibujar();
    if (g.cambio) cambiar(puntos.map((p) => [...p]));
  }
  capa.addEventListener('pointerup', soltar);
  capa.addEventListener('pointercancel', soltar);
  capa.addEventListener('pointerleave', (ev) => { if (!gesto || ev.pointerId !== gesto.id) lupa.hidden = true; });
  capa.addEventListener('contextmenu', (ev) => ev.preventDefault());   // el botón del lápiz borra
  new ResizeObserver(dibujar).observe(capa);

  return {
    pintar(op) {
      const antes = activa;
      activa = op.activa;
      dim = op.dim ?? [0, 0];
      capa.hidden = !activa;
      if (!activa) { gesto = null; if (antes) lupa.hidden = true; }   // la lupa también es del pincel
      if (!gesto) puntos = activa ? leer().map((p) => [...p]) : [];
      dibujar();
    },
  };
}
