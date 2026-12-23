// mascara.js — la zona pintada con el lápiz en Editar (H3b): de los trazos a una máscara de Siril.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Lo que se guarda son los trazos, no los píxeles: {r, b?, p}.
//   r  radio del pincel, como fracción del lado mayor de la foto
//   b  true si borra
//   p  'x,y,f x,y,f …' en enteros: x e y en diezmilésimas del ancho y del alto desde arriba a la
//      izquierda; f, el radio en ese punto en % de r (la presión del lápiz)
// La máscara se dibuja siempre al tamaño de la vista previa (rasterizar + suavizar) y para la foto
// entera se amplía (fitsMascara): la zona es la misma en la pantalla y al aplicar. Se escribe como
// FITS de 8 bits y la lee «mask_from_channel -channel=0 -filename=…».
// Arriba, las cuentas, sin DOM ni <canvas>, para probarlas en Node; abajo, la capa.

import { rectImagen, dibujarLupa, PALMA_MS, LUPA } from './puntos-fondo.js';

export const ARCHIVO_MASCARA = 'edicion-mascara.fit';
export const MAX_TRAZOS = 300;
export const PINCEL = { min: 0.005, max: 0.15, defecto: 0.04 };   // radio
const BORDE_MAX = 0.04;       // desenfoque (sigma) con el borde al máximo, fracción del lado mayor
const MAX_LETRAS = 40_000;    // de p, por trazo (unos 3000 puntos)
const TINTE = [70, 255, 120]; // verde: se distingue de las nebulosas y, con el filtro, en rojo

/** Un punto de un trazo → texto. */
export const aTexto = (x, y, f = 1) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(f * 100)}`;
const aPuntos = (p) => p.split(' ').map((q) => { const [x, y, f] = q.split(',').map(Number); return [x / 1e4, y / 1e4, f / 100]; });

/** Radio según la presión: solo el lápiz la mide de verdad; a media presión, el elegido. */
export function radioPresion(tipo, presion) {
  return tipo === 'pen' && presion > 0 ? Math.min(1.5, 0.5 + presion) : 1;
}

/** Lo que venga de edicion.json, limpio. */
export function trazosValidos(lista) {
  return (Array.isArray(lista) ? lista : [])
    .filter((z) => Number.isFinite(z?.r) && z.r > 0 && z.r <= 0.5 && typeof z.p === 'string' && z.p.length <= MAX_LETRAS &&
      /^-?\d{1,5},-?\d{1,5},\d{1,3}( -?\d{1,5},-?\d{1,5},\d{1,3})*$/.test(z.p))
    .slice(0, MAX_TRAZOS).map((z) => ({ r: z.r, ...(z.b ? { b: true } : {}), p: z.p }));
}

/** ¿Hay algo pintado? (borrar sobre nada no cuenta) */
export const hayPintado = (trazos) => Array.isArray(trazos) && trazos.some((z) => !z.b);

/**
 * Un tramo de a a b ([x, y, f]) sobre m (w×h, 0…255; fila 0 arriba): la distancia al segmento, con el
 * radio que va de uno a otro y un píxel de borde suave. Pintar deja el máximo; borrar, el mínimo.
 */
export function pintarTramo(m, w, h, r, borrar, a, b) {
  const lado = Math.max(w, h);
  const [ax, ay, ar] = [a[0] * w, a[1] * h, a[2] * r * lado];
  const [bx, by, br] = [b[0] * w, b[1] * h, b[2] * r * lado];
  const [dx, dy] = [bx - ax, by - ay];
  const largo2 = dx * dx + dy * dy;
  const R = Math.max(ar, br) + 1;
  const tope = borrar ? 0 : 255;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(w, Math.ceil(Math.max(ax, bx) + R));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(h, Math.ceil(Math.max(ay, by) + R));
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5 - ay;
    for (let x = x0, i = y * w + x0; x < x1; x++, i++) {
      if (m[i] === tope) continue;   // ya está pintado (o borrado) del todo
      const px = x + 0.5 - ax;
      let u = largo2 ? (px * dx + py * dy) / largo2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = px - u * dx, ey = py - u * dy;
      const c = ar + (br - ar) * u + 0.5 - Math.sqrt(ex * ex + ey * ey);
      if (c <= 0) continue;
      const v = c >= 1 ? 255 : Math.round(c * 255);
      if (borrar) { if (255 - v < m[i]) m[i] = 255 - v; } else if (v > m[i]) m[i] = v;
    }
  }
}

/** Todos los trazos, en orden, en una máscara nueva de w×h (sin suavizar). */
export function rasterizar(trazos, w, h) {
  const m = new Uint8Array(w * h);
  for (const z of trazos) {
    const p = aPuntos(z.p);
    // como al pintarlo: el primer punto y después los tramos
    for (let i = 0; i < p.length; i++) pintarTramo(m, w, h, z.r, z.b, p[Math.max(0, i - 1)], p[i]);
  }
  return m;
}

/** Suaviza el borde: tres medias móviles por eje, casi una gaussiana. borde: de 0 a 1. */
export function suavizar(m, w, h, borde) {
  const sigma = Math.max(0, borde) * BORDE_MAX * Math.max(w, h);
  const n = Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2);   // tres cajas de 2n+1 → sigma
  if (n < 1) return m;
  let a = Float32Array.from(m), b = new Float32Array(m.length);
  const d = 1 / (2 * n + 1);
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = 0;
      for (let i = -n; i <= n; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
      for (let x = 0; x < w; x++) {
        b[o + x] = s * d;
        s += a[o + Math.min(w - 1, x + n + 1)] - a[o + Math.max(0, x - n)];
      }
    }
    // por columnas, pero recorriendo filas enteras (la memoria va seguida)
    const s = new Float64Array(w);
    for (let i = -n; i <= n; i++) {
      const o = Math.min(h - 1, Math.max(0, i)) * w;
      for (let x = 0; x < w; x++) s[x] += b[o + x];
    }
    for (let y = 0; y < h; y++) {
      const o = y * w, mas = Math.min(h - 1, y + n + 1) * w, menos = Math.max(0, y - n) * w;
      for (let x = 0; x < w; x++) {
        a[o + x] = s[x] * d;
        s[x] += b[mas + x] - b[menos + x];
      }
    }
  }
  const r = new Uint8Array(m.length);
  for (let i = 0; i < r.length; i++) r[i] = a[i] + 0.5;
  return r;
}

/** La máscara m (w×h, fila 0 arriba) ampliada a W×H, como FITS de 8 bits (fila 0 abajo, como Siril). */
export function fitsMascara(m, w, h, W, H) {
  const cab = [['SIMPLE', 'T'], ['BITPIX', 8], ['NAXIS', 2], ['NAXIS1', W], ['NAXIS2', H]]
    .map(([k, v]) => `${k.padEnd(8)}= ${String(v).padStart(20)}`.padEnd(80)).join('') + 'END'.padEnd(80);
  const total = 2880 + Math.ceil((W * H) / 2880) * 2880;
  const s = new Uint8Array(total);
  s.fill(32, 0, 2880);
  s.set(new TextEncoder().encode(cab));
  // bilineal, con los centros de los píxeles alineados
  const xi = new Int32Array(W), xj = new Int32Array(W), xf = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = Math.min(w - 1, Math.max(0, (x + 0.5) * w / W - 0.5));
    xi[x] = Math.floor(u);
    xj[x] = Math.min(w - 1, xi[x] + 1);
    xf[x] = u - xi[x];
  }
  for (let y = 0; y < H; y++) {
    const v = Math.min(h - 1, Math.max(0, (y + 0.5) * h / H - 0.5));
    const y0 = Math.floor(v), fy = v - y0;
    const a = y0 * w, b = Math.min(h - 1, y0 + 1) * w;
    const o = 2880 + (H - 1 - y) * W;
    for (let x = 0; x < W; x++) {
      const i = xi[x], j = xj[x], fx = xf[x];
      const arriba = m[a + i] + (m[a + j] - m[a + i]) * fx;
      const abajo = m[b + i] + (m[b + j] - m[b + i]) * fx;
      s[o + x] = arriba + (abajo - arriba) * fy + 0.5;
    }
  }
  return s;
}

/** Parte de la foto dentro de la zona, de 0 a 1. */
export function parteCubierta(m) {
  let s = 0;
  for (let i = 0; i < m.length; i++) s += m[i];
  return m.length ? s / (255 * m.length) : 0;
}

/**
 * La capa del pincel sobre la vista previa. capa: el elemento encima de img; lienzo: su <canvas>, con
 * la zona teñida; anillo: el tamaño del pincel bajo la punta; lupa: la de puntos-fondo.js (con pinceles
 * finos). ajustes() → {radio, borrar, borde}; leer() → trazos; cambiar(trazos) al terminar cada uno;
 * alTocar(): el puntero está encima (para volver a enseñar el tinte).
 * → {pintar({activa, tinte, dim}), mascara(trazos, borde, dim)}
 */
export function capaPincel({ capa, lienzo, anillo, img, lupa, ajustes, leer, cambiar, alTocar }) {
  let dim = [0, 0];
  let activa = false;
  let tinte = false;
  let gesto = null;       // {id, tipo, borrar, r, p: [textos], ultimo: [x, y, f]}
  let dura = null;        // la máscara sin suavizar de hecho.trazos (más lo que se va pintando)
  let hecho = {};         // de qué trazos y tamaño es dura
  let dibujado = {};      // qué hay en el lienzo
  let cuadro = 0;
  let ultimoLapiz = -Infinity;
  const rect = () => rectImagen(capa.clientWidth, capa.clientHeight, ...dim);
  const local = (ev) => { const r = capa.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  // sin recortar: salirse de la foto a medio trazo es normal (el tramo se corta solo)
  const sitio = (ev) => {
    const r = rect(), [x, y] = local(ev);
    const lim = (v) => Math.min(1.5, Math.max(-0.5, v));
    return r.w ? [lim((x - r.x) / r.w), lim((y - r.y) / r.h)] : [0, 0];
  };
  const dentro = ([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  const borra = (ev) => ajustes().borrar || (ev.buttons & (2 | 32)) !== 0;

  function poner(trazos) {
    if (hecho.trazos === trazos && hecho.w === dim[0] && hecho.h === dim[1]) return;
    dura = rasterizar(trazos, ...dim);
    hecho = { trazos, w: dim[0], h: dim[1] };
    dibujado = {};
  }

  function tenir() {
    cuadro = 0;
    lienzo.hidden = !tinte && !gesto;
    if (!activa || lienzo.hidden || !dura) return;
    const r = rect();
    Object.assign(lienzo.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const { borde } = ajustes();
    if (!gesto && dibujado.dura === dura && dibujado.borde === borde) return;
    const [w, h] = dim;
    if (lienzo.width !== w || lienzo.height !== h) Object.assign(lienzo, { width: w, height: h });
    const m = suavizar(dura, w, h, borde);
    const g = lienzo.getContext('2d');
    const d = g.createImageData(w, h);
    const px = new Uint32Array(d.data.buffer);
    const color = TINTE[0] | (TINTE[1] << 8) | (TINTE[2] << 16);
    for (let i = 0; i < m.length; i++) if (m[i]) px[i] = (color | ((m[i] * 0.42) << 24)) >>> 0;
    g.putImageData(d, 0, 0);
    dibujado = gesto ? {} : { dura, borde };
  }
  const pedirTinte = () => { cuadro ||= requestAnimationFrame(tenir); };

  /** El anillo del pincel bajo la punta y, si es fino, la lupa. */
  function apuntar(ev, f) {
    const r = rect();
    const [x, y] = local(ev);
    const s = sitio(ev);
    if (!gesto && !dentro(s)) { esconder(); return; }
    const radio = ajustes().radio * Math.max(r.w, r.h) * f;
    Object.assign(anillo.style, { left: `${x}px`, top: `${y}px`, width: `${2 * radio}px`, height: `${2 * radio}px` });
    anillo.classList.toggle('borra', gesto ? gesto.borrar : borra(ev));
    anillo.hidden = false;
    const aumento = Math.min(LUPA.aumento, LUPA.lado / (3 * radio));
    dibujarLupa({ lupa, img, ev, f: aumento >= 2 && dentro(s) ? s : null, r, aumento,
      marca: (g, k, caja) => {
        if (!lienzo.hidden) g.drawImage(lienzo, ...caja);
        g.beginPath();
        g.arc(lupa.width / 2, lupa.height / 2, radio * aumento * (lupa.width / LUPA.lado), 0, 2 * Math.PI);
        g.stroke();
      } });
  }
  function esconder() { anillo.hidden = true; lupa.hidden = true; }

  function seguir(ev) {
    const f = radioPresion(gesto.tipo, ev.pressure);
    const [x, y] = sitio(ev);
    const r = rect();
    const u = gesto.ultimo;
    // ni un punto por cada temblor: al menos un décimo del radio
    if (Math.hypot((x - u[0]) * r.w, (y - u[1]) * r.h) < Math.max(1, gesto.r * Math.max(r.w, r.h) * 0.1)) return;
    if (gesto.letras > MAX_LETRAS - 30) return;
    const q = aTexto(x, y, f);
    const [b] = aPuntos(q);   // con el redondeo de lo guardado: al volver sale la misma máscara
    pintarTramo(dura, ...dim, gesto.r, gesto.borrar, u, b);
    gesto.p.push(q);
    gesto.letras += q.length + 1;
    gesto.ultimo = b;
  }

  capa.addEventListener('pointerdown', (ev) => {
    const tipo = ev.pointerType;
    if (tipo === 'pen') ultimoLapiz = ev.timeStamp;
    if (!activa || gesto || (tipo === 'touch' && ev.timeStamp - ultimoLapiz < PALMA_MS)) return;
    const s = sitio(ev);
    if (!dentro(s) || leer().length >= MAX_TRAZOS) return;
    const borrar = borra(ev);
    if (borrar && !hayPintado(leer())) return;
    alTocar();
    poner(leer());
    const q = aTexto(...s, radioPresion(tipo, ev.pressure));
    const [a] = aPuntos(q);
    gesto = { id: ev.pointerId, tipo, borrar, r: ajustes().radio, p: [q], letras: q.length, ultimo: a };
    pintarTramo(dura, ...dim, gesto.r, borrar, a, a);
    capa.setPointerCapture(ev.pointerId);
    ev.preventDefault();
    pedirTinte();
    apuntar(ev, a[2]);
  });
  capa.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'pen') ultimoLapiz = ev.timeStamp;
    if (!activa) return;
    if (!gesto) {
      if (ev.pointerType !== 'touch') { alTocar(); apuntar(ev, 1); }
      return;
    }
    if (ev.pointerId !== gesto.id) return;
    // el lápiz manda varias posiciones por fotograma: todas, para que las curvas salgan curvas
    const todos = ev.getCoalescedEvents?.() ?? [];
    for (const e of todos.length ? todos : [ev]) seguir(e);
    pedirTinte();
    apuntar(ev, gesto.ultimo[2]);
  });
  function soltar(ev) {
    if (!gesto || ev.pointerId !== gesto.id) return;
    const g = gesto;
    gesto = null;
    esconder();
    if (ev.type !== 'pointerup') { hecho = {}; poner(leer()); pedirTinte(); return; }   // cancelado: como estaba
    const trazos = [...leer(), { r: g.r, ...(g.borrar ? { b: true } : {}), p: g.p.join(' ') }];
    hecho.trazos = trazos;     // dura ya lo tiene
    dibujado = {};
    pedirTinte();
    cambiar(trazos);
  }
  capa.addEventListener('pointerup', soltar);
  capa.addEventListener('pointercancel', soltar);
  capa.addEventListener('pointerleave', (ev) => { if (!gesto || ev.pointerId !== gesto.id) esconder(); });
  capa.addEventListener('contextmenu', (ev) => ev.preventDefault());   // el botón del lápiz borra
  new ResizeObserver(() => { if (activa) pedirTinte(); }).observe(capa);

  return {
    pintar(op) {
      const antes = activa;
      activa = op.activa;
      tinte = op.tinte;
      if (op.dim) dim = op.dim;
      capa.hidden = !activa;
      if (!activa) { if (antes) esconder(); gesto = null; return; }
      if (!gesto) poner(leer());
      pedirTinte();
    },
    /** La máscara terminada (con el borde suave) de unos trazos, al tamaño de la vista previa. */
    mascara(trazos, borde, d) {
      const reciente = !gesto && hecho.trazos === trazos && hecho.w === d[0] && hecho.h === d[1];
      return suavizar(reciente ? dura : rasterizar(trazos, ...d), ...d, borde);
    },
  };
}
