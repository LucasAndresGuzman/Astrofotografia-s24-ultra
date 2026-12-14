// clasificar.js — de qué tipo es cada foto que se importa (E4).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Pistas, de más a menos fiable:
//   1. la cabecera FITS: IMAGETYP (o FRAME, FRAMETYP, OBSTYPE), que escriben los programas de
//      captura (NINA, APT, SharpCap, KStars, ASIAIR…): 'Light Frame', 'DARK', 'Flat Field'…
//   2. el nombre del archivo y, si no dice nada, el de sus carpetas, de la más cercana a la
//      más lejana: dark_001.cr2, Flats/IMG_1.dng, «oscuras/…»
//   3. ninguna: luz, que es lo normal en una foto suelta del cielo.
// Los dark flats (oscuras de las planas) van como bias: en los scripts de Siril el bias
// maestro solo se usa para calibrar las planas, que es justo lo que hace un dark flat.
// Los RAW/DNG no dicen su tipo (salvo por el nombre); la exposición de su EXIF podría delatar
// los bias, pero eso queda para más adelante.

const PALABRAS = {
  lights: ['light', 'lights', 'luz', 'luces', 'object', 'objeto', 'science'],
  darks: ['dark', 'darks', 'oscura', 'oscuras', 'oscuro', 'oscuros'],
  flats: ['flat', 'flats', 'plana', 'planas', 'flatfield', 'flatfields'],
  biases: ['bias', 'biases'],
  darkflat: ['darkflat', 'darkflats', 'flatdark', 'flatdarks'],
  // débiles: también son ajustes de la cámara en los nombres ("M42_Light_gain100_offset30"),
  // así que solo cuentan si no hay otra palabra
  biasDebil: ['offset', 'offsets', 'zero', 'zeros'],
};
const PALABRA_A_TIPO = new Map(Object.entries(PALABRAS).flatMap(([t, l]) => l.map((p) => [p, t])));
const CLAVES_FITS = ['IMAGETYP', 'FRAME', 'FRAMETYP', 'OBSTYPE'];
const ES_FITS = /\.(fits?|fts)$/i;
const NOMBRE = { lights: 'luz', darks: 'oscura', flats: 'plana', biases: 'bias' };

/** Tipo según un texto libre (valor de cabecera o trozo de ruta), o null. */
export function tipoDeTexto(texto) {
  const tokens = String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).map((t) => t.replace(/\d+$/, '').replace(/^\d+/, '')).filter(Boolean);
  const vistos = new Set(tokens.map((t) => PALABRA_A_TIPO.get(t)).filter(Boolean));
  if (vistos.has('darkflat') || (vistos.has('darks') && vistos.has('flats'))) return 'biases';
  for (const t of ['biases', 'flats', 'darks', 'lights']) if (vistos.has(t)) return t;
  return vistos.has('biasDebil') ? 'biases' : null;
}

/** Tarjetas de la cabecera FITS del primer HDU: {CLAVE: valor sin comillas}. */
export async function cabeceraFits(archivo, maxBloques = 12) {
  const bytes = new Uint8Array(await archivo.slice(0, 2880 * maxBloques).arrayBuffer());
  const r = {};
  for (let i = 0; i + 80 <= bytes.length; i += 80) {
    const tarjeta = String.fromCharCode(...bytes.subarray(i, i + 80));
    const clave = tarjeta.slice(0, 8).trim();
    if (i === 0 && clave !== 'SIMPLE') return null;  // no es FITS
    if (clave === 'END') break;
    if (tarjeta.slice(8, 10) !== '= ') continue;
    const valor = tarjeta.slice(10);
    const m = /^\s*'((?:[^']|'')*)'/.exec(valor);
    r[clave] = m ? m[1].replace(/''/g, "'").trim() : valor.split('/')[0].trim();
  }
  return r;
}

/** Ruta relativa de un archivo elegido con su carpeta (o soltado como carpeta). */
export function rutaDe(archivo) {
  return archivo.rutaRelativa || archivo.webkitRelativePath || archivo.name;
}

/**
 * Clasifica un archivo: → {tipo, motivo} con tipo en lights | darks | flats | biases.
 */
export async function clasificarArchivo(archivo) {
  if (ES_FITS.test(archivo.name)) {
    const cab = await cabeceraFits(archivo).catch(() => null);
    for (const c of CLAVES_FITS) {
      const tipo = cab?.[c] !== undefined ? tipoDeTexto(cab[c]) : null;
      if (tipo) return { tipo, motivo: `cabecera FITS: ${c} = ${cab[c]}` };
    }
  }
  const partes = rutaDe(archivo).split('/').filter(Boolean);
  const nombre = partes.pop() ?? archivo.name;
  const tipo = tipoDeTexto(nombre.replace(/\.[^.]+$/, ''));
  if (tipo) return { tipo, motivo: 'por el nombre' };
  for (const carpeta of partes.reverse()) {
    const t = tipoDeTexto(carpeta);
    if (t) return { tipo: t, motivo: `por la carpeta «${carpeta}»` };
  }
  return { tipo: 'lights', motivo: `sin pistas: ${NOMBRE.lights} por defecto` };
}

/**
 * Clasifica una tanda: → [{archivo, tipo, motivo}] en orden natural de ruta. alProgreso(hechos,
 * total) para tandas grandes (leer cabeceras FITS es rápido, pero son cientos).
 */
export async function clasificar(archivos, alProgreso) {
  const lista = [...archivos].sort((a, b) => rutaDe(a).localeCompare(rutaDe(b), undefined, { numeric: true }));
  const r = [];
  for (const [i, archivo] of lista.entries()) {
    r.push({ archivo, ...(await clasificarArchivo(archivo)) });
    alProgreso?.(i + 1, lista.length);
  }
  return r;
}

/**
 * Archivos soltados (arrastrar y soltar), entrando en las carpetas. Cada File lleva
 * rutaRelativa ("sesion/darks/d1.fit") para clasificar por carpeta.
 */
export async function archivosSoltados(dataTransfer) {
  const entradas = [...(dataTransfer.items ?? [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (!entradas.length) return [...(dataTransfer.files ?? [])];
  const r = [];
  const leerCarpeta = (lector) => new Promise((ok, mal) => lector.readEntries(ok, mal));
  async function recorrer(e, camino) {
    if (e.isFile) {
      const f = await new Promise((ok, mal) => e.file(ok, mal));
      f.rutaRelativa = `${camino}${f.name}`;
      r.push(f);
    } else if (e.isDirectory) {
      const lector = e.createReader();
      for (let lote; (lote = await leerCarpeta(lector)).length;)  // readEntries devuelve por lotes
        for (const hijo of lote) await recorrer(hijo, `${camino}${e.name}/`);
    }
  }
  for (const e of entradas) await recorrer(e, '');
  return r;
}
