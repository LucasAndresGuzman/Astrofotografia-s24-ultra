// catalogos.js — catálogos de estrellas para la astrometría sin conexión (G1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// El sitio publica en catalogos/ los tres catálogos de KStars que Siril usa en local
// (tools/catalogos-web.sh): namedstars, unnamedstars y deepstars (Tycho-2), comprimidos con
// gzip (39 MB) y con indice.json (tamaño y SHA-256 de cada uno sin comprimir). NOMAD no
// hace falta: con el parche 0014 es opcional.
//
// Se descargan una vez al almacén del navegador, en catalogos/. El motor los ve en
// /opfs/catalogos, y comandosCatalogos() da los «set core.catalogue_…» para que Siril los use.
// La marca catalogos/instalado.json se escribe al final, después de comprobar el SHA-256 de
// lo guardado: sin ella, los catálogos no cuentan como instalados.
//   leerIndice(base, pedir)                       → indice.json del sitio
//   descargarCatalogos({almacen, base, pedir, alProgreso, senal})
//   verificarCatalogos(almacen, marca, alProgreso) → lanza un error si algo no cuadra
//   estadoCatalogos(almacen)                      → {instalados, bytes, archivos, fecha} o
//                                                   {instalados: false, motivo}
//   borrarCatalogos(almacen)
//   comandosCatalogos(marca, raiz)                → líneas «set» para el script de Siril

import { Sha256 } from './sha256.js';

export const CARPETA = 'catalogos';
export const MARCA = `${CARPETA}/instalado.json`;
const TROZO = 4 << 20;   // al releer para comprobar

function error(codigo, mensaje, extra = {}) {
  return Object.assign(new Error(mensaje), { codigo, ...extra });
}

/** indice.json de los catálogos del sitio (base acaba en «/»). */
export async function leerIndice(base, pedir = fetch) {
  let r;
  try {
    r = await pedir(`${base}indice.json`, { cache: 'no-cache' });
  } catch (e) {
    throw error('red', `no se pudo pedir el índice de catálogos: ${e.message}`);
  }
  if (!r.ok) throw error('red', `índice de catálogos: HTTP ${r.status}`);
  const indice = await r.json();
  if (!Array.isArray(indice?.archivos) || !indice.archivos.length) throw error('indice', 'índice de catálogos vacío');
  return indice;
}

/** Los bytes de una respuesta, descomprimidos si vienen en gzip (el servidor puede haberlo
 *  hecho ya), contando los bytes recibidos. */
async function* trozos(respuesta, alRecibir, senal) {
  const lector = respuesta.body.getReader();
  const primero = await lector.read();
  if (primero.done) return;
  const esGzip = primero.value[0] === 0x1f && primero.value[1] === 0x8b;
  const recibido = new ReadableStream({
    start(c) { alRecibir(primero.value.length); c.enqueue(primero.value); },
    async pull(c) {
      const { done, value } = await lector.read();
      if (done) { c.close(); return; }
      alRecibir(value.length);
      c.enqueue(value);
    },
    cancel(m) { return lector.cancel(m); },
  });
  const salida = (esGzip ? recibido.pipeThrough(new DecompressionStream('gzip')) : recibido).getReader();
  try {
    for (;;) {
      if (senal?.aborted) throw senal.reason ?? new DOMException('cancelado', 'AbortError');
      const { done, value } = await salida.read();
      if (done) return;
      yield value;
    }
  } finally {
    salida.cancel().catch(() => {});
  }
}

/**
 * Descarga, comprueba y guarda los catálogos. alProgreso({archivo, hecho, total}) con bytes
 * comprimidos (los que pasan por la red). Si algo falla o se cancela, no deja nada a medias.
 * Devuelve la marca escrita.
 */
export async function descargarCatalogos({ almacen, base, pedir = fetch, alProgreso, senal } = {}) {
  const indice = await leerIndice(base, pedir);
  const total = indice.archivos.reduce((s, a) => s + (a.bytesComprimido ?? a.bytes), 0);
  let hecho = 0;
  const avisar = (archivo) => alProgreso?.({ archivo, hecho, total });
  await almacen.borrar(MARCA);
  try {
    for (const a of indice.archivos) {
      avisar(a.archivo);
      let r;
      try {
        r = await pedir(`${base}${a.archivo}.gz`, { signal: senal, cache: 'no-cache' });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        throw error('red', `no se pudo descargar ${a.archivo}: ${e.message}`);
      }
      if (!r.ok) throw error('red', `${a.archivo}: HTTP ${r.status}`);
      const h = new Sha256();
      const partes = [];
      let bytes = 0;
      for await (const t of trozos(r, (n) => { hecho += n; avisar(a.archivo); }, senal)) {
        h.update(t); partes.push(t); bytes += t.length;
      }
      if (senal?.aborted) throw senal.reason ?? new DOMException('cancelado', 'AbortError');
      const suma = h.hex();
      if (bytes !== a.bytes || suma !== a.sha256)
        throw error('verificacion', `${a.archivo} llegó dañado (${bytes} bytes, SHA-256 ${suma.slice(0, 12)}…)`,
          { archivo: a.archivo });
      await almacen.escribir(`${CARPETA}/${a.archivo}`, new Blob(partes));
    }
    const marca = {
      fecha: new Date().toISOString(),
      origen: indice.origen ?? '',
      archivos: indice.archivos.map(({ archivo, clave, bytes, sha256 }) => ({ archivo, clave, bytes, sha256 })),
    };
    // lo guardado se vuelve a leer y comprobar antes de darlo por bueno
    await verificarCatalogos(almacen, marca);
    await almacen.escribir(MARCA, JSON.stringify(marca, null, 1));
    return marca;
  } catch (e) {
    await almacen.borrar(CARPETA).catch(() => {});
    throw e;
  }
}

/** Relee los catálogos guardados y comprueba tamaño y SHA-256 con la marca. */
export async function verificarCatalogos(almacen, marca, alProgreso) {
  const total = marca.archivos.reduce((s, a) => s + a.bytes, 0);
  let hecho = 0;
  for (const a of marca.archivos) {
    let f;
    try { f = await almacen.archivo(`${CARPETA}/${a.archivo}`); } catch {
      throw error('falta', `falta ${a.archivo}`, { archivo: a.archivo });
    }
    if (f.size !== a.bytes) throw error('verificacion', `${a.archivo}: ${f.size} bytes en vez de ${a.bytes}`, { archivo: a.archivo });
    const h = new Sha256();
    for (let i = 0; i < f.size; i += TROZO) {
      h.update(new Uint8Array(await f.slice(i, i + TROZO).arrayBuffer()));
      hecho += Math.min(TROZO, f.size - i);
      alProgreso?.({ archivo: a.archivo, hecho, total });
    }
    if (h.hex() !== a.sha256) throw error('verificacion', `${a.archivo}: el SHA-256 no coincide`, { archivo: a.archivo });
  }
}

/** Si están instalados: sin releerlos (eso es verificarCatalogos), solo marca y tamaños. */
export async function estadoCatalogos(almacen) {
  let marca;
  try {
    marca = JSON.parse(await almacen.leerTexto(MARCA));
  } catch {
    const hay = (await almacen.listar(CARPETA)).length > 0;
    return { instalados: false, motivo: hay ? 'incompletos' : 'no' };
  }
  const lista = new Map((await almacen.listar(CARPETA)).map((x) => [x.nombre, x.tamaño]));
  for (const a of marca.archivos ?? [])
    if (lista.get(a.archivo) !== a.bytes) return { instalados: false, motivo: 'incompletos', marca };
  return {
    instalados: true,
    bytes: marca.archivos.reduce((s, a) => s + a.bytes, 0),
    archivos: marca.archivos.map((a) => a.archivo),
    fecha: marca.fecha,
    marca,
  };
}

export async function borrarCatalogos(almacen) {
  await almacen.borrar(CARPETA);
}

/** Las líneas «set» que apuntan Siril a los catálogos (raiz: donde el motor ve el almacén). */
export function comandosCatalogos(marca, raiz = '/opfs') {
  return marca.archivos
    .filter((a) => /^catalogue_[a-z0-9]+$/.test(a.clave ?? ''))
    .map((a) => `set core.${a.clave}=${raiz}/${CARPETA}/${a.archivo}`);
}
