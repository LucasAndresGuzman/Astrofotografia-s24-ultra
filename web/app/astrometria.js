// astrometria.js — resolver la placa del resultado con Siril y los catálogos locales (G2).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// El solucionador de Siril (platesolve) necesita el centro aproximado, la focal y el tamaño de
// píxel. En un móvil, la escala sale de la focal equivalente en 35 mm (EXIF
// FocalLengthIn35mmFilm, o la cámara elegida): con ella, el «píxel equivalente» es la
// diagonal de 35 mm repartida entre la diagonal de la imagen.
//
// Con el parche 0015, la búsqueda cercana de Siril prueba centros cada 0,6° dentro de un
// radio (10° por defecto), así que basta un centro aproximado: el objeto de la foto. Con
// campos de más de 25° (la cámara principal: 90° × 67°) hay dos pasos: primero un recorte
// central de 25° (con la foto entera, la proyección se aleja demasiado de la del catálogo con
// un centro equivocado) y luego la foto entera con el centro ya exacto.
//
//   escalaCamara({ancho, alto, focal35})        → {focal, pixel, segundos, campo: [w, h]}
//   planResolver({ruta, ancho, alto, focal35, ra, dec, radio, salida}) → {pasos, escala}
//     cada paso: {script, recorte}; el último guarda la imagen resuelta en «salida».
//     pasoFinal(plan, centro) da el último paso con el centro hallado en el anterior.
//   leerSolucion(lineas)   → {ra, dec, segundos, giro, campo} o {error} (del registro de Siril)
//   leerWcs(cabecera)      → WCS de la cabecera FITS (TAN con SIP)
//   pixelACielo(wcs, x, y) / cieloAPixel(wcs, ra, dec)   (píxeles FITS: desde 1, y hacia arriba)
//   giroWcs(wcs), centroWcs(wcs, ancho, alto), textoCoordenadas(ra, dec)

const DIAGONAL_35 = 43.2666;   // mm, diagonal del formato de 35 mm
const RAD = Math.PI / 180;
export const CAMPO_MAXIMO = 25;   // grados: por encima, primero un recorte central
const fijo = (x, n) => Number(x).toFixed(n);

/** Cámaras del Galaxy S24 Ultra (focal equivalente en 35 mm), por si el EXIF no la trae. */
export const CAMARAS = [
  { clave: 'gran-angular', focal35: 13, nombre: 'Gran angular (0,6×)' },
  { clave: 'principal', focal35: 23, nombre: 'Principal (1×)' },
  { clave: 'tele3', focal35: 67, nombre: 'Tele 3×' },
  { clave: 'tele5', focal35: 111, nombre: 'Tele 5×' },
];

export function escalaCamara({ ancho, alto, focal35 }) {
  if (!(ancho > 0 && alto > 0 && focal35 > 0)) throw new Error('faltan el tamaño de la imagen o la focal');
  const pixel = (DIAGONAL_35 * 1000) / Math.hypot(ancho, alto);   // µm equivalentes
  const segundos = (206.264806 * pixel) / focal35;
  return { focal: focal35, pixel, segundos, campo: [(ancho * segundos) / 3600, (alto * segundos) / 3600] };
}

function comandoPlatesolve({ ra, dec, e, campo, radio }) {
  const partes = [`platesolve ${fijo(ra, 4)},${fijo(dec, 4)}`, `-focal=${fijo(e.focal, 2)}`, `-pixelsize=${fijo(e.pixel, 3)}`];
  // por encima de 5°, Siril busca estrellas solo en el centro: con el campo entero hay más
  if (campo > 5) partes.push('-nocrop');
  partes.push(`-radius=${fijo(radio, 1)}`);
  return partes.join(' ');
}

const comillas = (ruta) => (/\s/.test(ruta) ? `"${ruta}"` : ruta);

export function planResolver({ ruta, ancho, alto, focal35, ra, dec, radio = 10, salida }) {
  const e = escalaCamara({ ancho, alto, focal35 });
  const grande = Math.max(...e.campo);
  const final = (centro) => ({
    recorte: null,
    script: [`load ${comillas(ruta)}`,
      comandoPlatesolve({ ra: centro.ra, dec: centro.dec, e, campo: grande, radio: centro.exacto ? 2 : radio }),
      `save ${comillas(salida)}`].join('\n'),
  });
  if (grande <= CAMPO_MAXIMO) return { escala: e, pasos: [final({ ra, dec })], final };
  // recorte central de CAMPO_MAXIMO grados (con la proporción de la imagen)
  const f = CAMPO_MAXIMO / grande;
  const w = Math.round(ancho * f), h = Math.round(alto * f);
  const x = Math.floor((ancho - w) / 2), y = Math.floor((alto - h) / 2);
  const recorte = { x, y, w, h };
  const primero = {
    recorte,
    script: [`load ${comillas(ruta)}`, `crop ${x} ${y} ${w} ${h}`,
      comandoPlatesolve({ ra, dec, e, campo: CAMPO_MAXIMO, radio })].join('\n'),
  };
  return { escala: e, pasos: [primero, null], final };
}

/** El último paso, con el centro que dio el anterior (el del recorte es el de la imagen). */
export function pasoFinal(plan, centro) {
  return plan.final({ ...centro, exacto: true });
}

function sexagesimal(t) {
  const m = /^([+-]?)(\d+)\s+(\d+)\s+([\d.]+)$/.exec(t.trim());
  if (!m) return NaN;
  const v = Number(m[2]) + Number(m[3]) / 60 + Number(m[4]) / 3600;
  return m[1] === '-' ? -v : v;
}

/** Lo que dice Siril al resolver (las líneas del registro). */
export function leerSolucion(lineas) {
  const texto = lineas.join('\n');
  const fallo = /Plate solving failed:\s*(.+)/.exec(texto);
  if (fallo) return { error: fallo[1].trim() };
  // Siril escribe la solución y luego, a veces, avisa de que no pudo afinarla en el centro
  // nuevo (la solución vale igual: el aviso sale cuando ya estaba a la primera)
  const c = /Image center: alpha:\s*([\d\s.]+),\s*delta:\s*([+-]?[\d\s.]+)/.exec(texto);
  const r = /Resolution:\s*([\d.]+)\s*arcsec\/px/.exec(texto);
  const g = /Up is ([+-]?[\d.]+) deg CounterclockWise/.exec(texto);
  if (!c || !r) return { error: /solve succeeded/.test(texto) ? 'no se entiende la solución de Siril' : 'sin solución' };
  return {
    ra: sexagesimal(c[1]) * 15,
    dec: sexagesimal(c[2]),
    segundos: Number(r[1]),
    giro: g ? ((Number(g[1]) % 360) + 540) % 360 - 180 : null,
    aviso: /Plate solving warning/.test(texto),
  };
}

/** Las tarjetas de una cabecera FITS (texto de bloques de 80 caracteres) que hacen falta. */
export function leerWcs(cabecera) {
  const v = {};
  for (let i = 0; i + 8 <= cabecera.length; i += 80) {
    const t = cabecera.slice(i, i + 80);
    const clave = t.slice(0, 8).trim();
    if (clave === 'END') break;
    if (t[8] !== '=') continue;
    let valor = t.slice(10).split('/')[0].trim();
    if (valor.startsWith("'")) valor = valor.replace(/^'|'\s*$/g, '').trim();
    else valor = Number(valor);
    v[clave] = valor;
  }
  if (!/TAN/.test(v.CTYPE1 ?? '') || v.CRVAL1 === undefined) return null;
  let cd;
  if (v.CD1_1 !== undefined) cd = [[v.CD1_1, v.CD1_2 ?? 0], [v.CD2_1 ?? 0, v.CD2_2]];
  else {
    const [c1, c2] = [v.CDELT1 ?? 1, v.CDELT2 ?? 1];
    cd = [[c1 * (v.PC1_1 ?? 1), c1 * (v.PC1_2 ?? 0)], [c2 * (v.PC2_1 ?? 0), c2 * (v.PC2_2 ?? 1)]];
  }
  const sip = (letra) => {
    const orden = v[`${letra}_ORDER`];
    if (!orden) return null;
    const t = [];
    for (let p = 0; p <= orden; p++)
      for (let q = 0; p + q <= orden; q++) {
        const c = v[`${letra}_${p}_${q}`];
        if (c) t.push([p, q, c]);
      }
    return t;
  };
  return { crpix: [v.CRPIX1, v.CRPIX2], crval: [v.CRVAL1, v.CRVAL2], cd,
    a: sip('A'), b: sip('B'), ap: sip('AP'), bp: sip('BP') };
}

const polinomio = (t, u, w) => (t ? t.reduce((s, [p, q, c]) => s + c * u ** p * w ** q, 0) : 0);

/** Píxel (FITS: desde 1, y hacia arriba) → [ra, dec] en grados. */
export function pixelACielo(wcs, x, y) {
  const u = x - wcs.crpix[0], w = y - wcs.crpix[1];
  const uu = u + polinomio(wcs.a, u, w), ww = w + polinomio(wcs.b, u, w);
  const xi = (wcs.cd[0][0] * uu + wcs.cd[0][1] * ww) * RAD;
  const eta = (wcs.cd[1][0] * uu + wcs.cd[1][1] * ww) * RAD;
  const [a0, d0] = [wcs.crval[0] * RAD, wcs.crval[1] * RAD];
  const den = Math.cos(d0) - eta * Math.sin(d0);
  const ra = a0 + Math.atan2(xi, den);
  const dec = Math.atan2(Math.sin(d0) + eta * Math.cos(d0), Math.hypot(xi, den));
  return [((ra / RAD) % 360 + 360) % 360, dec / RAD];
}

/** [ra, dec] → píxel [x, y] (FITS), o null si queda detrás del plano tangente. */
export function cieloAPixel(wcs, ra, dec) {
  const [a0, d0] = [wcs.crval[0] * RAD, wcs.crval[1] * RAD];
  const a = ra * RAD - a0, d = dec * RAD;
  const den = Math.sin(d) * Math.sin(d0) + Math.cos(d) * Math.cos(d0) * Math.cos(a);
  if (den <= 0) return null;
  const xi = (Math.cos(d) * Math.sin(a)) / den / RAD;
  const eta = ((Math.sin(d) * Math.cos(d0) - Math.cos(d) * Math.sin(d0) * Math.cos(a)) / den) / RAD;
  const [[p, q], [r, s]] = wcs.cd;
  const det = p * s - q * r;
  const uu = (s * xi - q * eta) / det, ww = (-r * xi + p * eta) / det;
  const u = uu + polinomio(wcs.ap, uu, ww), w = ww + polinomio(wcs.bp, uu, ww);
  return [u + wcs.crpix[0], w + wcs.crpix[1]];
}

/** Giro del norte respecto a «arriba», en grados hacia el este (como «Up is … wrt. N» de Siril). */
export function giroWcs(wcs) {
  const [[, ], [r, s]] = wcs.cd;
  const det = wcs.cd[0][0] * s - wcs.cd[0][1] * r;
  // con la imagen volteada (det > 0) el sentido se invierte
  return (Math.atan2(det < 0 ? r : -r, s) / RAD);
}

/** Centro de una imagen de ancho × alto. */
export function centroWcs(wcs, ancho, alto) {
  return pixelACielo(wcs, (ancho + 1) / 2, (alto + 1) / 2);
}

/** «05h 32m 00s · −1° 30′ 00″» */
export function textoCoordenadas(ra, dec) {
  const h = (((ra % 360) + 360) % 360) / 15;
  const s = Math.round(h * 3600);
  const hh = Math.floor(s / 3600) % 24, mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const signo = dec < 0 ? '−' : '+';
  const a = Math.round(Math.abs(dec) * 3600);
  const dd = Math.floor(a / 3600), dm = Math.floor((a % 3600) / 60), ds = a % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(hh)}h ${dos(mm)}m ${dos(ss)}s · ${signo}${dd}° ${dos(dm)}′ ${dos(ds)}″`;
}
