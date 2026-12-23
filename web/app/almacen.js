// almacen.js — dónde guarda la interfaz sus archivos (E2).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Un almacén es un árbol de archivos con rutas relativas separadas por "/". Hay dos:
//   AlmacenOpfs     el disco privado del navegador (OPFS). Es el mismo que el motor wasm monta
//                   en /opfs, así que Siril ve lo que se guarda aquí en /opfs/<ruta>.
//   AlmacenMemoria  en memoria: para las pruebas y para navegadores sin OPFS (se pierde al
//                   cerrar).
// En la app (etapa D) habrá un tercero sobre el almacenamiento interno de Android, con la
// misma interfaz:
//   escribir(ruta, datos)   datos: Blob/File, ArrayBuffer, Uint8Array o texto; crea carpetas
//   leer(ruta)              → Uint8Array (error con codigo 'no-existe' si no está)
//   leerTexto(ruta)         → string
//   archivo(ruta)           → File, sin leerlo entero (para leer solo trozos con slice)
//   listar(ruta)            → [{nombre, tipo: 'archivo'|'carpeta', tamaño}] ordenado; [] si no existe
//   existe(ruta)            → boolean
//   borrar(ruta)            archivo o carpeta entera; no falla si no existe
//   mover(origen, destino)  un archivo a otra ruta (crea carpetas; el destino no debe existir)

function partes(ruta) {
  const p = String(ruta).split('/').filter((x) => x && x !== '.');
  if (p.some((x) => x === '..')) throw new Error(`ruta no válida: ${ruta}`);
  return p;
}

function noExiste(ruta) {
  return Object.assign(new Error(`no existe: ${ruta}`), { codigo: 'no-existe' });
}

const ordenar = (lista) => lista.sort((a, b) => a.nombre.localeCompare(b.nombre, undefined, { numeric: true }));

async function aBytes(datos) {
  if (typeof datos === 'string') return new TextEncoder().encode(datos);
  if (datos instanceof Uint8Array) return datos.slice();
  if (datos instanceof ArrayBuffer) return new Uint8Array(datos.slice(0));
  if (typeof Blob !== 'undefined' && datos instanceof Blob) return new Uint8Array(await datos.arrayBuffer());
  throw new TypeError('datos no admitidos');
}

export class AlmacenMemoria {
  tipo = 'memoria';
  #archivos = new Map();   // ruta → Uint8Array
  #carpetas = new Set();   // carpetas creadas (también las vacías)

  #registrarCarpetas(p) {
    for (let i = 1; i < p.length; i++) this.#carpetas.add(p.slice(0, i).join('/'));
  }

  async escribir(ruta, datos) {
    const p = partes(ruta);
    const clave = p.join('/');
    if (this.#carpetas.has(clave)) throw new Error(`es una carpeta: ${ruta}`);
    this.#registrarCarpetas(p);
    this.#archivos.set(clave, await aBytes(datos));
  }

  async leer(ruta) {
    const d = this.#archivos.get(partes(ruta).join('/'));
    if (!d) throw noExiste(ruta);
    return d.slice();
  }

  async leerTexto(ruta) { return new TextDecoder().decode(await this.leer(ruta)); }

  async archivo(ruta) {
    const p = partes(ruta);
    const d = this.#archivos.get(p.join('/'));
    if (!d) throw noExiste(ruta);
    return new File([d], p.at(-1));
  }

  async listar(ruta = '') {
    const pre = partes(ruta).join('/');
    const base = pre ? `${pre}/` : '';
    const r = new Map();
    for (const [k, d] of this.#archivos)
      if (k.startsWith(base) && !k.slice(base.length).includes('/'))
        r.set(k.slice(base.length), { nombre: k.slice(base.length), tipo: 'archivo', tamaño: d.byteLength });
    for (const k of this.#carpetas)
      if (k.startsWith(base) && k !== pre && !k.slice(base.length).includes('/'))
        r.set(k.slice(base.length), { nombre: k.slice(base.length), tipo: 'carpeta', tamaño: 0 });
    return ordenar([...r.values()]);
  }

  async existe(ruta) {
    const k = partes(ruta).join('/');
    return this.#archivos.has(k) || this.#carpetas.has(k);
  }

  async crearCarpeta(ruta) {
    const p = partes(ruta);
    this.#registrarCarpetas([...p, '']);
  }

  async mover(origen, destino) {
    const de = partes(origen).join('/');
    const d = this.#archivos.get(de);
    if (!d) throw noExiste(origen);
    if (await this.existe(destino)) throw new Error(`ya existe: ${destino}`);
    await this.escribir(destino, d);
    this.#archivos.delete(de);
  }

  async borrar(ruta) {
    const k = partes(ruta).join('/');
    for (const a of [...this.#archivos.keys()]) if (a === k || a.startsWith(`${k}/`)) this.#archivos.delete(a);
    for (const c of [...this.#carpetas]) if (c === k || c.startsWith(`${k}/`)) this.#carpetas.delete(c);
  }
}

export class AlmacenOpfs {
  tipo = 'opfs';
  #raiz;

  constructor(raiz) { this.#raiz = raiz; }

  /** El OPFS del origen; falla si el navegador no lo tiene (p. ej. algunos modos privados). */
  static async abrir() {
    if (!navigator.storage?.getDirectory) throw new Error('este navegador no tiene OPFS');
    return new AlmacenOpfs(await navigator.storage.getDirectory());
  }

  async #carpeta(p, crear = false) {
    let d = this.#raiz;
    for (const x of p) d = await d.getDirectoryHandle(x, { create: crear });
    return d;
  }

  async #archivo(ruta) {
    const p = partes(ruta);
    try {
      return await (await this.#carpeta(p.slice(0, -1))).getFileHandle(p.at(-1));
    } catch (e) {
      if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') throw noExiste(ruta);
      throw e;
    }
  }

  async escribir(ruta, datos) {
    const p = partes(ruta);
    const dir = await this.#carpeta(p.slice(0, -1), true);
    const existia = await dir.getFileHandle(p.at(-1)).then(() => true, () => false);
    const h = await dir.getFileHandle(p.at(-1), { create: true });
    // createWritable escribe en un archivo aparte y lo cambia por el bueno al cerrar: si algo
    // falla a medias, el archivo anterior queda intacto
    const w = await h.createWritable();
    try {
      await w.write(typeof Blob !== 'undefined' && datos instanceof Blob ? datos : await aBytes(datos));
      await w.close();
    } catch (e) {
      await w.abort().catch(() => {});
      // si era nuevo, no se deja vacío (sin espacio, una toma de 0 bytes en el proyecto; E15)
      // tras abort() el navegador puede tenerlo bloqueado un instante: se reintenta (H2)
      for (let i = 0; !existia && i < 20; i++) {
        try { await dir.removeEntry(p.at(-1)); break; } catch (err) {
          if (err.name !== 'NoModificationAllowedError') break;
          await new Promise((r) => setTimeout(r, 10 + 10 * i));
        }
      }
      throw e;
    }
  }

  async leer(ruta) {
    return new Uint8Array(await (await (await this.#archivo(ruta)).getFile()).arrayBuffer());
  }

  async leerTexto(ruta) { return (await (await this.#archivo(ruta)).getFile()).text(); }

  async archivo(ruta) { return (await this.#archivo(ruta)).getFile(); }

  async listar(ruta = '') {
    let d;
    try { d = await this.#carpeta(partes(ruta)); } catch { return []; }
    const r = [];
    for await (const [nombre, h] of d.entries())
      r.push({ nombre, tipo: h.kind === 'directory' ? 'carpeta' : 'archivo',
        tamaño: h.kind === 'file' ? (await h.getFile()).size : 0 });
    return ordenar(r);
  }

  async existe(ruta) {
    const p = partes(ruta);
    if (!p.length) return true;
    let d;
    try { d = await this.#carpeta(p.slice(0, -1)); } catch { return false; }
    for (const pedir of [(n) => d.getFileHandle(n), (n) => d.getDirectoryHandle(n)]) {
      try { await pedir(p.at(-1)); return true; } catch { /* sigue */ }
    }
    return false;
  }

  async crearCarpeta(ruta) { await this.#carpeta(partes(ruta), true); }

  async mover(origen, destino) {
    const h = await this.#archivo(origen);
    if (await this.existe(destino)) throw new Error(`ya existe: ${destino}`);
    const p = partes(destino);
    const carpeta = await this.#carpeta(p.slice(0, -1), true);
    // move() de OPFS cambia de carpeta sin copiar los datos (Chrome 110+, Safari 16.4+)
    if (typeof h.move === 'function') {
      try { await h.move(carpeta, p.at(-1)); return; } catch (e) { if (e.name !== 'NotSupportedError') throw e; }
    }
    await this.escribir(destino, await h.getFile());
    await this.borrar(origen);
  }

  async borrar(ruta) {
    const p = partes(ruta);
    if (!p.length) throw new Error('no se borra la raíz');
    let d;
    try { d = await this.#carpeta(p.slice(0, -1)); } catch { return; }
    await d.removeEntry(p.at(-1), { recursive: true }).catch((e) => {
      if (e.name !== 'NotFoundError') throw e;
    });
  }

  /**
   * Pide al navegador que no borre estos datos cuando le falte espacio (por defecto OPFS es
   * "best effort"). Chrome decide sin preguntar; devuelve si quedó persistente.
   */
  async persistir() {
    try { return await navigator.storage.persist(); } catch { return false; }
  }
}
