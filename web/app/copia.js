// copia.js — copia de seguridad de un proyecto en un solo archivo .zip (E18d).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Los proyectos viven en el disco privado del navegador (OPFS): si se borran los datos del sitio,
// se van. Una copia es un ZIP normal, sin comprimir (las fotos casi no encogen), con los archivos
// del proyecto tal cual: también se abre con cualquier programa.
//   hacerCopia(almacen, repo, id, op)     → {blob, archivos, bytes}
//   abrirCopia(blob)                      → {ficha, entradas, fotos, bytes}   (solo lee el índice)
//   restaurarCopia(almacen, repo, copia, op) → el proyecto nuevo
//   op: {alProgreso({hechos, total, bytes, totalBytes}), señal: AbortSignal}
//
// Nada se lee entero en memoria. El Blob de la copia se compone de trozos del OPFS, sin duplicarlos
// (el navegador los lee al descargarlo); antes se recorren por partes para el CRC-32 que pide ZIP.
// Con más de 4 GB se usa ZIP64.
//
// Errores: ErrorCopia con .codigo = 'no-es-copia' | 'mas-nueva' | 'danada' | 'cancelada'.
import { t } from './idioma.js';
import { TIPOS, EXTENSIONES, FORMATO, nombreSeguro } from './proyectos.js';

const TROZO = 4 * 1024 * 1024;
const LIMITE32 = 0xFFFFFFFF;
const TIPOS_TOMA = new Set(TIPOS.map((x) => x.clave));

export class ErrorCopia extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorCopia';
    this.codigo = codigo;
  }
}
const danada = () => new ErrorCopia('danada', t('La copia está dañada o incompleta. Vuelve a copiarla o a descargarla.'));
const noEsCopia = () => new ErrorCopia('no-es-copia', t('Este archivo no es una copia de un proyecto de ASTRO.'));
function seguir(señal) {
  if (señal?.aborted) throw new ErrorCopia('cancelada', t('Cancelado.'));
}

// ── CRC-32, de ocho en ocho bytes ────────────────────────────────────────────
const TABLAS = Array.from({ length: 8 }, () => new Uint32Array(256));
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
  TABLAS[0][i] = c;
}
for (let i = 0; i < 256; i++)
  for (let k = 1; k < 8; k++) TABLAS[k][i] = (TABLAS[k - 1][i] >>> 8) ^ TABLAS[0][TABLAS[k - 1][i] & 255];

/** CRC-32 de un Uint8Array, siguiendo a uno anterior. */
export function crc32(d, previo = 0) {
  const [a, b, c, e, f, g, h, i] = TABLAS;
  let r = ~previo, p = 0;
  for (const fin = d.length - 7; p < fin; p += 8) {
    r ^= d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24);
    r = i[r & 255] ^ h[(r >>> 8) & 255] ^ g[(r >>> 16) & 255] ^ f[r >>> 24] ^ e[d[p + 4]] ^ c[d[p + 5]] ^ b[d[p + 6]] ^ a[d[p + 7]];
  }
  for (; p < d.length; p++) r = (r >>> 8) ^ a[(r ^ d[p]) & 255];
  return ~r >>> 0;
}

async function crcBlob(blob, señal, alLeer) {
  let crc = 0;
  for (let p = 0; p < blob.size; p += TROZO) {
    seguir(señal);
    const d = new Uint8Array(await blob.slice(p, p + TROZO).arrayBuffer());
    crc = crc32(d, crc);
    alLeer?.(d.length);
  }
  return crc;
}

// ── escribir el ZIP ──────────────────────────────────────────────────────────
function campos(lista) {   // [[bytes, valor], …] en little-endian
  const d = new DataView(new ArrayBuffer(lista.reduce((s, [n]) => s + n, 0)));
  let p = 0;
  for (const [n, v] of lista) {
    if (n === 2) d.setUint16(p, v, true);
    else if (n === 4) d.setUint32(p, v, true);
    else d.setBigUint64(p, BigInt(v), true);
    p += n;
  }
  return new Uint8Array(d.buffer);
}

function fechaDos(ms) {
  const f = new Date(ms);
  if (!(f.getFullYear() >= 1980 && f.getFullYear() < 2108)) return [0, 0x21];
  return [(f.getHours() << 11) | (f.getMinutes() << 5) | (f.getSeconds() >> 1),
    ((f.getFullYear() - 1980) << 9) | ((f.getMonth() + 1) << 5) | f.getDate()];
}

/** El ZIP de [{ruta, blob, crc, fecha}]. limite: desde qué tamaño hace falta ZIP64 (las pruebas lo bajan). */
export function componerZip(entradas, limite = LIMITE32) {
  const partes = [], indice = [];
  let pos = 0, tamIndice = 0;
  const poner = (...x) => { for (const d of x) { partes.push(d); pos += d.size ?? d.length; } };
  for (const { ruta, blob, crc, fecha } of entradas) {
    const nombre = new TextEncoder().encode(ruta);
    const [hora, dia] = fechaDos(fecha);
    const n = blob.size, donde = pos;
    const grande = n >= limite, lejos = donde >= limite;
    const tam = grande ? LIMITE32 : n;
    const extra = grande ? campos([[2, 1], [2, 16], [8, n], [8, n]]) : new Uint8Array(0);
    const version = grande || lejos ? 45 : 20;
    // 0x0800: nombres en UTF-8; método 0: sin comprimir
    poner(campos([[4, 0x04034b50], [2, version], [2, 0x0800], [2, 0], [2, hora], [2, dia], [4, crc], [4, tam], [4, tam],
      [2, nombre.length], [2, extra.length]]), nombre, extra, blob);
    const extraI = grande || lejos ? campos([[2, 1], [2, (grande ? 16 : 0) + (lejos ? 8 : 0)],
      ...(grande ? [[8, n], [8, n]] : []), ...(lejos ? [[8, donde]] : [])]) : new Uint8Array(0);
    const ficha = [campos([[4, 0x02014b50], [2, version], [2, version], [2, 0x0800], [2, 0], [2, hora], [2, dia], [4, crc], [4, tam], [4, tam],
      [2, nombre.length], [2, extraI.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, lejos ? LIMITE32 : donde]]), nombre, extraI];
    indice.push(...ficha);
    tamIndice += ficha.reduce((s, x) => s + x.length, 0);
  }
  const inicio = pos, total = entradas.length;
  poner(...indice);
  if (inicio >= limite || tamIndice >= limite || total >= 0xFFFF) {
    const fin64 = pos;
    poner(campos([[4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, total], [8, total], [8, tamIndice], [8, inicio]]),
      campos([[4, 0x07064b50], [4, 0], [8, fin64], [4, 1]]),
      campos([[4, 0x06054b50], [2, 0], [2, 0], [2, 0xFFFF], [2, 0xFFFF], [4, LIMITE32], [4, LIMITE32], [2, 0]]));
  } else {
    poner(campos([[4, 0x06054b50], [2, 0], [2, 0], [2, total], [2, total], [4, tamIndice], [4, inicio], [2, 0]]));
  }
  return new Blob(partes, { type: 'application/zip' });
}

// ── leer el ZIP ──────────────────────────────────────────────────────────────
const vistaDe = async (blob, a, b) => new DataView(await blob.slice(a, b).arrayBuffer());

/** Las entradas de un ZIP: [{ruta, blob (sus bytes en el ZIP), metodo, tamaño, crc}]. */
export async function leerZip(blob) {
  const desde = Math.max(0, blob.size - 65557);
  const cola = await vistaDe(blob, desde, blob.size);
  let f = cola.byteLength - 22;
  while (f >= 0 && cola.getUint32(f, true) !== 0x06054b50) f--;
  if (f < 0) {
    // un ZIP cortado empieza bien y le falta el final
    const d = blob.size >= 4 && await vistaDe(blob, 0, 4);
    throw d && d.getUint32(0, true) === 0x04034b50 ? danada() : noEsCopia();
  }
  try {
    let n = cola.getUint16(f + 10, true), tam = cola.getUint32(f + 12, true), inicio = cola.getUint32(f + 16, true);
    if (f >= 20 && cola.getUint32(f - 20, true) === 0x07064b50) {
      const p = Number(cola.getBigUint64(f - 12, true));
      const z = await vistaDe(blob, p, p + 56);
      if (z.getUint32(0, true) !== 0x06064b50) throw danada();
      [n, tam, inicio] = [32, 40, 48].map((x) => Number(z.getBigUint64(x, true)));
    }
    if (inicio + tam > blob.size) throw danada();
    const d = await vistaDe(blob, inicio, inicio + tam);
    const r = [];
    for (let p = 0, i = 0; i < n; i++) {
      if (d.getUint32(p, true) !== 0x02014b50) throw danada();
      const metodo = d.getUint16(p + 10, true), crc = d.getUint32(p + 16, true);
      let guardado = d.getUint32(p + 20, true), tamaño = d.getUint32(p + 24, true), donde = d.getUint32(p + 42, true);
      const [ln, le, lc] = [28, 30, 32].map((x) => d.getUint16(p + x, true));
      const ruta = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, ln));
      for (let e = p + 46 + ln; e + 4 <= p + 46 + ln + le; e += 4 + d.getUint16(e + 2, true)) {
        if (d.getUint16(e, true) !== 1) continue;
        let q = e + 4;
        const sig = () => { q += 8; return Number(d.getBigUint64(q - 8, true)); };
        if (tamaño === LIMITE32) tamaño = sig();
        if (guardado === LIMITE32) guardado = sig();
        if (donde === LIMITE32) donde = sig();
      }
      p += 46 + ln + le + lc;
      if (ruta.endsWith('/')) continue;   // carpeta
      const c = await vistaDe(blob, donde, donde + 30);
      if (c.getUint32(0, true) !== 0x04034b50) throw danada();
      const a = donde + 30 + c.getUint16(26, true) + c.getUint16(28, true);
      if (a + guardado > blob.size) throw danada();
      r.push({ ruta, blob: blob.slice(a, a + guardado), metodo, tamaño, crc });
    }
    return r;
  } catch (e) {
    throw e instanceof RangeError ? danada() : e;   // un campo que apunta fuera del archivo
  }
}

/** Los bytes de una entrada, sin comprimir. Un ZIP rehecho en un ordenador viene comprimido. */
async function contenido(e) {
  if (e.metodo === 0) return e.blob;
  if (e.metodo !== 8) throw danada();
  try {
    return await new Response(e.blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
  } catch { throw danada(); }
}

// ── el proyecto ──────────────────────────────────────────────────────────────
/** Lo que no va en la copia porque la app lo vuelve a hacer: intermedios, maestros y previas. */
export function sobra(ruta) {
  return /^(process|masters)\//.test(ruta) || /(^|\/)\./.test(ruta) ||
    /^(exportar\.\w+|edicion-(base|previa|mascara)[\w-]*\.\w+|astrometria-resuelta\.fit)$/.test(ruta);
}

async function recorrer(almacen, base, pre = '') {
  const r = [];
  for (const x of await almacen.listar(pre ? `${base}/${pre}` : base)) {
    const ruta = pre ? `${pre}/${x.nombre}` : x.nombre;
    if (sobra(x.tipo === 'carpeta' ? `${ruta}/` : ruta)) continue;
    if (x.tipo === 'carpeta') r.push(...await recorrer(almacen, base, ruta));
    else r.push({ ruta, tamaño: x.tamaño });
  }
  return r;
}

const esFoto = (ruta) => TIPOS_TOMA.has(ruta.split('/')[0]) && ruta.split('/').length === 2;
const resumir = (l) => ({ archivos: l.length, fotos: l.filter((x) => esFoto(x.ruta)).length, bytes: l.reduce((s, x) => s + x.tamaño, 0) });

/** Lo que llevaría la copia: {archivos, fotos, bytes}. */
export async function medirCopia(almacen, repo, id) {
  return resumir(await recorrer(almacen, repo.carpeta(id)));
}

export async function hacerCopia(almacen, repo, id, { alProgreso, señal, limite } = {}) {
  await repo.obtener(id);   // que exista
  const base = repo.carpeta(id);
  const lista = await recorrer(almacen, base);
  // la ficha, la primera: así se reconoce la copia
  lista.sort((a, b) => (b.ruta === 'proyecto.json') - (a.ruta === 'proyecto.json'));
  const { bytes: totalBytes, archivos } = resumir(lista);
  let bytes = 0;
  const entradas = [];
  for (const { ruta } of lista) {
    seguir(señal);
    const archivo = await almacen.archivo(`${base}/${ruta}`);
    const blob = ruta === 'astrometria.json' ? await sinFecha(almacen, base, archivo) : archivo;
    const crc = await crcBlob(blob, señal, (n) => { bytes += n; alProgreso?.({ hechos: entradas.length, total: archivos, bytes, totalBytes }); });
    entradas.push({ ruta, blob, crc, fecha: archivo.lastModified });
  }
  alProgreso?.({ hechos: archivos, total: archivos, bytes, totalBytes });
  const blob = componerZip(entradas, limite);
  return { blob, archivos, bytes: blob.size };
}

// astrometria.json apunta la fecha del resultado.fit que resolvió: si no coincide, está anticuada.
// Al restaurar cambia la fecha; en la copia se quita si estaba al día y al restaurar se pone la nueva.
async function sinFecha(almacen, base, archivo) {
  try {
    const a = JSON.parse(await archivo.text());
    if (a.resultadoModificado !== (await almacen.archivo(`${base}/resultado.fit`)).lastModified) return archivo;
    return new Blob([JSON.stringify({ ...a, resultadoModificado: null }, null, 1)]);
  } catch { return archivo; }
}
async function conFecha(almacen, base) {
  try {
    const a = JSON.parse(await almacen.leerTexto(`${base}/astrometria.json`));
    if (a.resultadoModificado !== null) return;
    a.resultadoModificado = (await almacen.archivo(`${base}/resultado.fit`)).lastModified;
    await almacen.escribir(`${base}/astrometria.json`, JSON.stringify(a, null, 1));
  } catch { /* sin astrometría */ }
}

/** Lee el índice y la ficha de una copia, sin tocar nada. */
export async function abrirCopia(blob) {
  const todas = (await leerZip(blob)).filter((e) => !/(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(e.ruta));
  // si se rehízo el ZIP en un ordenador, puede ir todo dentro de una carpeta
  const f = todas.filter((e) => /(^|\/)proyecto\.json$/.test(e.ruta)).sort((a, b) => a.ruta.length - b.ruta.length)[0];
  if (!f || f.tamaño > 1e6) throw noEsCopia();
  const pre = f.ruta.slice(0, -'proyecto.json'.length);
  let ficha;
  try { ficha = JSON.parse(await (await contenido(f)).text()); } catch { throw danada(); }
  if (typeof ficha?.nombre !== 'string') throw noEsCopia();
  if (ficha.formato > FORMATO) throw new ErrorCopia('mas-nueva', t('Esta copia es de una versión más nueva de ASTRO. Recarga la página para actualizarla.'));
  const entradas = [];
  for (const e of todas) {
    if (!e.ruta.startsWith(pre) || e === f) continue;
    const ruta = e.ruta.slice(pre.length);
    // nada fuera de la carpeta del proyecto
    if (ruta.split('/').some((x) => !x || x === '.' || x === '..') || /[\\\0]/.test(ruta) || sobra(ruta)) continue;
    if (TIPOS_TOMA.has(ruta.split('/')[0]) && !(esFoto(ruta) && EXTENSIONES.test(ruta))) continue;
    entradas.push({ ...e, ruta });
  }
  return { ficha, entradas, ...resumir(entradas) };
}

/** Crea un proyecto nuevo con la copia; si falla o se cancela, no queda nada a medias. */
export async function restaurarCopia(almacen, repo, copia, { alProgreso, señal } = {}) {
  const { entradas, bytes: totalBytes } = copia;
  return repo.restaurar(copia.ficha, async (base) => {
    let bytes = 0;
    const usados = {};
    for (const [i, e] of entradas.entries()) {
      seguir(señal);
      const datos = await contenido(e);
      if (datos.size !== e.tamaño) throw danada();
      const crc = await crcBlob(datos, señal, (n) => { bytes += n; alProgreso?.({ hechos: i, total: entradas.length, bytes, totalBytes }); });
      if (crc !== e.crc) throw danada();
      // las fotos, con un nombre que Siril acepte; en una copia sin tocar ya lo es
      const [tipo, nombre] = e.ruta.split('/');
      const ruta = esFoto(e.ruta) ? `${tipo}/${nombreSeguro(nombre, usados[tipo] ??= new Set())}` : e.ruta;
      await almacen.escribir(`${base}/${ruta}`, datos);
    }
    seguir(señal);
    await conFecha(almacen, base);
    alProgreso?.({ hechos: entradas.length, total: entradas.length, bytes, totalBytes });
  });
}
