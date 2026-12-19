// anotaciones.js — qué hay en la foto resuelta y dónde dibujarlo (G2c).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Con el WCS de la astrometría (astrometria.js, G2a) proyecta sobre la imagen del visor las
// líneas de las constelaciones, sus nombres, los objetos Messier y otros conocidos, y las
// estrellas con nombre (objetos-cielo.js, de los datos de Siril). Sin DOM, para probarlo en Node.
//
// Coordenadas: las de la vista previa del visor (vista.jpg), en píxeles con el origen en la
// esquina superior izquierda y el píxel j entre j y j+1. vista.jpg es resultado.fit con las
// filas al revés (Siril guarda la fila de abajo primero) y, si es grande, reducido
// (resample -maxdim); medido con Siril, también con fotos JPEG del móvil (G2c):
//   x = (X − 0,5)·ancho_vista/ancho      y = (alto − Y + 0,5)·alto_vista/alto
// con (X, Y) el píxel FITS (desde 1, y hacia arriba) y ancho × alto los de resultado.fit.
//
//   calcularAnotaciones(wcs, {tamano, vista, idioma}) → {lineas, objetos, escala}
//     lineas:  [[x0, y0, x1, y1, …], …]  tramos de las figuras de las constelaciones
//     objetos: [{clave, tipo, titulo, x, y, radio, mag}]  tipo constelacion|messier|otro|estrella;
//              radio en píxeles de la vista (tamaño aparente del objeto, 0 si no se sabe)
//     escala:  segundos de arco por píxel de la vista
//   colocarEtiquetas(etiquetas) → las que caben sin taparse, por orden de prioridad
import { OBJETOS, LINEAS } from './objetos-cielo.js';
import { cieloAPixel, pixelACielo } from './astrometria.js';

const RAD = Math.PI / 180;
const TIPOS = { m: 'messier', e: 'estrella', c: 'constelacion', o: 'otro' };
const PASO_LINEA = 0.25;        // grados entre puntos de un segmento (los círculos máximos se curvan)
const MARGEN = 0.15;            // fracción de la diagonal: se calcula también un poco fuera de la imagen
// solo para buscar: no son un objeto que marcar
const SOLO_BUSQUEDA = new Set(['o:Tres Marías']);

const vector = (ra, dec) => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
const esfericas = ([x, y, z]) => [((Math.atan2(y, x) / RAD) + 360) % 360, Math.asin(Math.max(-1, Math.min(1, z))) / RAD];
const angulo = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / RAD;

/** Píxel FITS → vista y vuelta. */
export function fitsAVista([X, Y], tamano, vista) {
  return [(X - 0.5) * vista[0] / tamano[0], (tamano[1] - Y + 0.5) * vista[1] / tamano[1]];
}
export function vistaAFits([x, y], tamano, vista) {
  return [x * tamano[0] / vista[0] + 0.5, tamano[1] + 0.5 - y * tamano[1] / vista[1]];
}

export function calcularAnotaciones(wcs, { tamano, vista = tamano, idioma = 'es' }) {
  const [W, H] = tamano;
  const centro = vector(...pixelACielo(wcs, (W + 1) / 2, (H + 1) / 2));
  // radio del campo: hasta la esquina más lejana, más un margen
  const esquinas = [[0.5, 0.5], [W + 0.5, 0.5], [0.5, H + 0.5], [W + 0.5, H + 0.5]];
  const radio = Math.max(...esquinas.map(([x, y]) => angulo(centro, vector(...pixelACielo(wcs, x, y))))) * (1 + MARGEN);
  const escala = Math.sqrt(Math.abs(wcs.cd[0][0] * wcs.cd[1][1] - wcs.cd[0][1] * wcs.cd[1][0])) * 3600 * W / vista[0];
  const [mx, my] = [vista[0] * MARGEN, vista[1] * MARGEN];

  // un punto del cielo en la vista, o null si cae lejos (el polinomio SIP no vale fuera de la imagen)
  function proyectar(v) {
    if (angulo(centro, v) > radio) return null;
    const [ra, dec] = esfericas(v);
    const p = cieloAPixel(wcs, ra, dec);
    if (!p) return null;
    const q = fitsAVista(p, tamano, vista);
    if (q[0] < -mx || q[0] > vista[0] + mx || q[1] < -my || q[1] > vista[1] + my) return null;
    // ida y vuelta: descarta los pliegues del polinomio
    if (angulo(v, vector(...pixelACielo(wcs, ...p))) > Math.max(0.02, escala / 3600 * 2)) return null;
    return q;
  }
  const dentro = ([x, y]) => x >= 0 && x <= vista[0] && y >= 0 && y <= vista[1];

  const lineas = [];
  for (let i = 0; i < LINEAS.length; i += 4) {
    const a = vector(LINEAS[i], LINEAS[i + 1]), b = vector(LINEAS[i + 2], LINEAS[i + 3]);
    const largo = angulo(a, b);
    if (Math.min(angulo(centro, a), angulo(centro, b)) > radio + largo) continue;
    const n = Math.max(1, Math.ceil(largo / PASO_LINEA));
    const s = Math.sin(largo * RAD);
    let tramo = [], visible = false;
    const cerrar = () => { if (tramo.length >= 4 && visible) lineas.push(tramo); tramo = []; visible = false; };
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      // interpolación sobre el círculo máximo
      const [ka, kb] = s < 1e-9 ? [1 - f, f] : [Math.sin((1 - f) * largo * RAD) / s, Math.sin(f * largo * RAD) / s];
      const p = proyectar([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]]);
      if (!p) { cerrar(); continue; }
      tramo.push(p[0], p[1]);
      if (dentro(p)) visible = true;
    }
    cerrar();
  }

  const objetos = [];
  for (const [t, nombre, es, en, ra, dec, , mag, diametro] of OBJETOS) {
    const clave = `${t}:${nombre}`;
    if (SOLO_BUSQUEDA.has(clave)) continue;
    const p = proyectar(vector(ra, dec));
    if (!p || !dentro(p)) continue;
    const comun = idioma === 'en' ? en : es;
    const titulo = t === 'm' ? nombre : (comun || nombre);
    objetos.push({ clave, tipo: TIPOS[t], titulo, x: p[0], y: p[1],
      radio: diametro ? diametro * 30 / escala : 0, mag: mag ?? null });
  }
  return { lineas, objetos, escala };
}

/** Prioridad de una etiqueta: más baja, antes. */
export function prioridad(o) {
  if (o.tipo === 'constelacion') return 0;
  if (o.tipo === 'messier' || o.tipo === 'otro') return 1 + (o.mag ?? 6) / 100;
  return 2 + (o.mag ?? 6) / 100;
}

/** De [{…, caja: [x0, y0, x1, y1]}], las que no se tapan con otra anterior en prioridad. */
export function colocarEtiquetas(etiquetas) {
  const puestas = [];
  for (const e of [...etiquetas].sort((a, b) => prioridad(a) - prioridad(b))) {
    const [a0, b0, a1, b1] = e.caja;
    if (puestas.some(({ caja: [c0, d0, c1, d1] }) => a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1)) continue;
    puestas.push(e);
  }
  return puestas;
}
