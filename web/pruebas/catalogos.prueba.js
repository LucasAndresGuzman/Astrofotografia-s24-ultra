// catalogos.prueba.js — pruebas de la descarga de catálogos y del SHA-256 por trozos (G1).
// tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { Sha256 } from '../app/sha256.js';
import { AlmacenMemoria } from '../app/almacen.js';
import {
  descargarCatalogos, verificarCatalogos, estadoCatalogos, borrarCatalogos, comandosCatalogos, MARCA,
} from '../app/catalogos.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

const hexDe = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (u8) => hexDe(await crypto.subtle.digest('SHA-256', u8));

function datos(n, semilla) {
  const d = new Uint8Array(n);
  let x = semilla;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; d[i] = (x >>> 16) & 0xff; }
  return d;
}

async function gzip(u8) {
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** Un «sitio» con dos catálogos: uno en gzip y otro que el servidor ya da descomprimido. */
async function sitio({ dañar = false, faltar = null } = {}) {
  const a = datos(300_000, 1), b = datos(70_001, 2);
  const indice = {
    origen: 'prueba',
    archivos: [
      { archivo: 'uno.dat', clave: 'catalogue_namedstars', bytes: a.length, sha256: await sha(a) },
      { archivo: 'dos.dat', clave: 'catalogue_tycho2', bytes: b.length, sha256: await sha(b) },
    ],
  };
  const gzA = await gzip(a);
  indice.archivos[0].bytesComprimido = gzA.length;
  indice.archivos[1].bytesComprimido = b.length;
  const malo = b.slice(); malo[500] ^= 1;
  const rutas = {
    'cat/indice.json': JSON.stringify(indice),
    'cat/uno.dat.gz': gzA,
    'cat/dos.dat.gz': dañar ? malo : b,
  };
  if (faltar) delete rutas[faltar];
  const pedidas = [];
  const pedir = async (url, op = {}) => {
    pedidas.push(url);
    if (op.signal?.aborted) throw new DOMException('cancelado', 'AbortError');
    const d = rutas[url];
    if (d === undefined) return new Response('no', { status: 404 });
    // en trozos de 64 KB, como llega de la red
    const u8 = typeof d === 'string' ? new TextEncoder().encode(d) : d;
    let i = 0;
    return new Response(new ReadableStream({
      pull(c) {
        if (i >= u8.length) { c.close(); return; }
        c.enqueue(u8.slice(i, i + 65536)); i += 65536;
      },
    }));
  };
  return { a, b, indice, pedir, pedidas };
}

const casos = {
  async 'SHA-256 por trozos: vectores conocidos y lo mismo que crypto.subtle'() {
    igual(new Sha256().hex(), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'vacío');
    igual(new Sha256().update(new TextEncoder().encode('abc')).hex(),
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'abc');
    const d = datos(200_003, 7);
    // trozos de tamaños raros, que parten bloques de 64 bytes por cualquier sitio
    for (const pasos of [[1], [63, 1, 64, 65], [55, 56, 57], [100_000]]) {
      const h = new Sha256();
      for (let i = 0, k = 0; i < d.length; k++) { const n = pasos[k % pasos.length]; h.update(d.subarray(i, i + n)); i += n; }
      igual(h.hex(), await sha(d), `trozos ${pasos}`);
    }
    for (const n of [55, 56, 63, 64, 119, 120])
      igual(new Sha256().update(d.subarray(0, n)).hex(), await sha(d.subarray(0, n)), `${n} bytes`);
  },

  async 'descargar: comprueba, guarda, escribe la marca y da los comandos para Siril'() {
    const s = await sitio();
    const al = new AlmacenMemoria();
    const avisos = [];
    const marca = await descargarCatalogos({ almacen: al, base: 'cat/', pedir: s.pedir, alProgreso: (p) => avisos.push(p) });
    igual(s.pedidas, ['cat/indice.json', 'cat/uno.dat.gz', 'cat/dos.dat.gz'], 'pedidas');
    igual([...(await al.leer('catalogos/uno.dat'))].slice(0, 5), [...s.a.slice(0, 5)], 'uno descomprimido');
    igual((await al.leer('catalogos/dos.dat')).length, s.b.length, 'dos');
    const total = s.indice.archivos.reduce((x, a) => x + a.bytesComprimido, 0);
    igual([avisos.at(-1).hecho, avisos.at(-1).total], [total, total], 'progreso al final');
    if (avisos.some((p, i) => i && p.hecho < avisos[i - 1].hecho)) throw new Error('el progreso retrocede');
    const e = await estadoCatalogos(al);
    igual([e.instalados, e.bytes, e.archivos], [true, s.a.length + s.b.length, ['uno.dat', 'dos.dat']], 'estado');
    igual(e.fecha, marca.fecha, 'fecha');
    igual(comandosCatalogos(marca), ['set core.catalogue_namedstars=/opfs/catalogos/uno.dat',
      'set core.catalogue_tycho2=/opfs/catalogos/dos.dat'], 'comandos');
    await verificarCatalogos(al, marca);
    await borrarCatalogos(al);
    igual(await estadoCatalogos(al), { instalados: false, motivo: 'no' }, 'borrados');
  },

  async 'descargar: si algo llega dañado o falta, no deja nada'() {
    const s = await sitio({ dañar: true });
    const al = new AlmacenMemoria();
    let err;
    try { await descargarCatalogos({ almacen: al, base: 'cat/', pedir: s.pedir }); } catch (x) { err = x; }
    igual([err?.codigo, err?.archivo], ['verificacion', 'dos.dat'], 'dañado');
    igual([await al.listar('catalogos'), await estadoCatalogos(al)], [[], { instalados: false, motivo: 'no' }], 'nada guardado');
    const f = await sitio({ faltar: 'cat/dos.dat.gz' });
    err = null;
    try { await descargarCatalogos({ almacen: al, base: 'cat/', pedir: f.pedir }); } catch (x) { err = x; }
    igual([err?.codigo, err?.message], ['red', 'dos.dat: HTTP 404'], 'falta');
    igual(await al.listar('catalogos'), [], 'nada guardado (falta)');
    err = null;
    try { await descargarCatalogos({ almacen: al, base: 'otro/', pedir: f.pedir }); } catch (x) { err = x; }
    igual(err?.codigo, 'red', 'sin índice');
  },

  async 'cancelar a medias no deja nada'() {
    const s = await sitio();
    const al = new AlmacenMemoria();
    const c = new AbortController();
    let err;
    try {
      await descargarCatalogos({ almacen: al, base: 'cat/', pedir: s.pedir, senal: c.signal,
        alProgreso: (p) => { if (p.hecho > 0) c.abort(); } });
    } catch (x) { err = x; }
    igual(err?.name, 'AbortError', 'cancelado');
    igual(await al.listar('catalogos'), [], 'nada guardado');
  },

  async 'estado y verificar ven un archivo cortado o cambiado'() {
    const s = await sitio();
    const al = new AlmacenMemoria();
    const marca = await descargarCatalogos({ almacen: al, base: 'cat/', pedir: s.pedir });
    await al.escribir('catalogos/dos.dat', s.b.slice(0, 1000));
    igual([(await estadoCatalogos(al)).instalados, (await estadoCatalogos(al)).motivo], [false, 'incompletos'], 'cortado');
    const cambiado = s.b.slice(); cambiado[70_000] ^= 0x80;
    await al.escribir('catalogos/dos.dat', cambiado);
    igual((await estadoCatalogos(al)).instalados, true, 'mismo tamaño: el estado no lo ve');
    let err;
    try { await verificarCatalogos(al, marca); } catch (x) { err = x; }
    igual([err?.codigo, err?.archivo], ['verificacion', 'dos.dat'], 'verificar sí');
    await al.borrar(MARCA);
    igual(await estadoCatalogos(al), { instalados: false, motivo: 'incompletos' }, 'sin marca');
    // una clave rara no llega al script de Siril
    igual(comandosCatalogos({ archivos: [{ archivo: 'x.dat', clave: 'catalogue_x; quit' }] }), [], 'clave rara');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
