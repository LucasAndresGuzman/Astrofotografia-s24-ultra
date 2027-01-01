// proyectos.js — modelo de proyecto (E2): proyectos con sus tomas por tipo.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Disposición en el almacén (almacen.js; en la web, OPFS, que el motor ve en /opfs):
//   proyectos/<id>/proyecto.json   {formato, id, nombre, creado, modificado}
//   proyectos/<id>/lights/         tomas de luz (el objeto)
//   proyectos/<id>/darks/          oscuras (tapa puesta, misma exposición)
//   proyectos/<id>/flats/          planas (campo uniforme)
//   proyectos/<id>/biases/         bias (exposición mínima)
// Los nombres de carpeta son los de los scripts estándar de Siril, que E6 seguirá. La lista
// de tomas sale de los archivos, no del JSON: lo que hay en la carpeta es la verdad. El id no
// cambia al renombrar, así las rutas que ya conoce el motor siguen valiendo.
//
// Errores: ErrorProyecto con .codigo = 'nombre-vacio' | 'nombre-largo' | 'nombre-repetido' |
// 'no-existe' | 'tipo-desconocido'.
import { t } from './idioma.js';

export const TIPOS = [
  { clave: 'lights', nombre: t('Luz'), singular: t('toma de luz') },
  { clave: 'darks', nombre: t('Oscuras'), singular: t('oscura') },
  { clave: 'flats', nombre: t('Planas'), singular: t('plana') },
  { clave: 'biases', nombre: t('Bias'), singular: t('bias|una') },
];
const CLAVES = TIPOS.map((x) => x.clave);
export const EXTENSIONES = /\.(fits?|fts|dng|cr[23]|nef|arw|orf|rw2|raf|pef|tiff?|png|jpe?g)$/i;
export const MAX_NOMBRE = 80;
const RAIZ = 'proyectos';
export const FORMATO = 1;

export class ErrorProyecto extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorProyecto';
    this.codigo = codigo;
  }
}

/** Nombre de archivo que Siril y cualquier sistema de archivos aceptan, sin repetir en usados. */
export function nombreSeguro(nombre, usados) {
  let n = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_');
  if (!n.replace(/[._]/g, '')) n = `archivo${n}`;
  const base = n;
  for (let i = 2; usados.has(n.toLowerCase()); i++) n = `${i}_${base}`;
  usados.add(n.toLowerCase());
  return n;
}

function limpiarNombre(nombre) {
  const n = String(nombre ?? '').replace(/\s+/g, ' ').trim();
  if (!n) throw new ErrorProyecto('nombre-vacio', t('El proyecto necesita un nombre.'));
  if (n.length > MAX_NOMBRE) throw new ErrorProyecto('nombre-largo', t('El nombre no puede pasar de {n} caracteres.', { n: MAX_NOMBRE }));
  return n;
}

function comprobarTipo(tipo) {
  if (!CLAVES.includes(tipo)) throw new ErrorProyecto('tipo-desconocido', `Tipo de toma desconocido: ${tipo}`);
}

export class Proyectos {
  #a;
  #reloj;
  #nuevoId;

  /**
   * @param almacen   un almacén de almacen.js
   * @param [op.reloj] () => Date (las pruebas lo fijan)
   * @param [op.nuevoId] () => string
   */
  constructor(almacen, op = {}) {
    this.#a = almacen;
    this.#reloj = op.reloj ?? (() => new Date());
    this.#nuevoId = op.nuevoId ??
      (() => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  }

  /** Carpeta del proyecto dentro del almacén (para el motor: /opfs/<carpeta>). */
  carpeta(id) { return `${RAIZ}/${id}`; }

  async #leerFicha(id) {
    let texto;
    try {
      texto = await this.#a.leerTexto(`${RAIZ}/${id}/proyecto.json`);
    } catch (e) {
      if (e.codigo === 'no-existe') return null;
      throw e;
    }
    try {
      const f = JSON.parse(texto);
      if (typeof f?.nombre !== 'string') throw new Error('sin nombre');
      return f;
    } catch {
      return null;
    }
  }

  async #guardarFicha(f) {
    await this.#a.escribir(`${RAIZ}/${f.id}/proyecto.json`, JSON.stringify(f, null, 1));
  }

  async #recuento(id) {
    const r = {};
    for (const t of CLAVES)
      r[t] = (await this.#a.listar(`${RAIZ}/${id}/${t}`)).filter((x) => x.tipo === 'archivo').length;
    return r;
  }

  /**
   * Todos los proyectos, el modificado más recientemente primero:
   * [{id, nombre, creado, modificado, recuento: {lights, darks, flats, biases}}].
   * Una carpeta sin proyecto.json legible sale con dañado: true (y su id como nombre), para
   * poder borrarla desde la interfaz.
   */
  async listar() {
    const r = [];
    for (const c of await this.#a.listar(RAIZ)) {
      if (c.tipo !== 'carpeta') continue;
      const f = await this.#leerFicha(c.nombre);
      r.push(f ? { ...f, recuento: await this.#recuento(c.nombre) }
        : { id: c.nombre, nombre: c.nombre, dañado: true, creado: '', modificado: '', recuento: await this.#recuento(c.nombre) });
    }
    return r.sort((a, b) => b.modificado.localeCompare(a.modificado) || a.nombre.localeCompare(b.nombre));
  }

  async #nombreLibre(nombre, salvoId) {
    const n = nombre.toLocaleLowerCase('es');
    for (const p of await this.listar())
      if (p.id !== salvoId && p.nombre.toLocaleLowerCase('es') === n)
        throw new ErrorProyecto('nombre-repetido', t('Ya hay un proyecto que se llama «{nombre}».', { nombre: p.nombre }));
  }

  async crear(nombre) {
    nombre = limpiarNombre(nombre);
    await this.#nombreLibre(nombre);
    const ahora = this.#reloj().toISOString();
    const f = { formato: FORMATO, id: this.#nuevoId(), nombre, creado: ahora, modificado: ahora };
    for (const t of CLAVES) await this.#a.crearCarpeta(`${RAIZ}/${f.id}/${t}`);
    await this.#guardarFicha(f);
    return { ...f, recuento: Object.fromEntries(CLAVES.map((t) => [t, 0])) };
  }

  /** El nombre que tendrá un proyecto restaurado: si ya está cogido, «… (copia)», «… (copia 2)»… */
  async nombreDeCopia(nombre) {
    const base = limpiarNombre(String(nombre).slice(0, MAX_NOMBRE));
    const usados = new Set((await this.listar()).map((p) => p.nombre.toLocaleLowerCase('es')));
    let n = base;
    for (let i = 1; usados.has(n.toLocaleLowerCase('es')); i++) {
      const cola = i === 1 ? ` (${t('copia')})` : ` (${t('copia')} ${i})`;
      n = base.slice(0, MAX_NOMBRE - cola.length).trimEnd() + cola;
    }
    return n;
  }

  /**
   * Proyecto nuevo a partir de la ficha de una copia (E18d, copia.js). llenar(carpeta) escribe sus
   * archivos; la ficha va al final y, si llenar falla, se borra todo.
   */
  async restaurar({ nombre, creado }, llenar) {
    const id = this.#nuevoId();
    const ahora = this.#reloj().toISOString();
    const fecha = new Date(creado);
    try {
      for (const t of CLAVES) await this.#a.crearCarpeta(`${RAIZ}/${id}/${t}`);
      await llenar(this.carpeta(id));
      await this.#guardarFicha({ formato: FORMATO, id, nombre: await this.nombreDeCopia(nombre),
        creado: Number.isNaN(fecha.getTime()) ? ahora : fecha.toISOString(), modificado: ahora });
    } catch (e) {
      await this.borrar(id).catch(() => {});
      throw e;
    }
    return this.obtener(id);
  }

  async obtener(id) {
    const f = await this.#leerFicha(id);
    if (!f) throw new ErrorProyecto('no-existe', t('Ese proyecto ya no existe.'));
    return { ...f, recuento: await this.#recuento(id) };
  }

  async renombrar(id, nombre) {
    nombre = limpiarNombre(nombre);
    const f = await this.obtener(id);
    await this.#nombreLibre(nombre, id);
    const g = { formato: f.formato, id, nombre, creado: f.creado, modificado: this.#reloj().toISOString() };
    await this.#guardarFicha(g);
    return { ...g, recuento: f.recuento };
  }

  async borrar(id) {
    if (!/^[\w.-]+$/.test(id)) throw new ErrorProyecto('no-existe', t('Ese proyecto no existe.'));
    await this.#a.borrar(`${RAIZ}/${id}`);
  }

  async #tocar(id) {
    const f = await this.#leerFicha(id);
    if (!f) throw new ErrorProyecto('no-existe', t('Ese proyecto ya no existe.'));
    f.modificado = this.#reloj().toISOString();
    await this.#guardarFicha(f);
  }

  /** Tomas de un tipo: [{nombre, tamaño}] por nombre (orden natural: 2 antes que 10). */
  async tomas(id, tipo) {
    comprobarTipo(tipo);
    return (await this.#a.listar(`${RAIZ}/${id}/${tipo}`))
      .filter((x) => x.tipo === 'archivo').map(({ nombre, tamaño }) => ({ nombre, tamaño }));
  }

  /**
   * Copia archivos (File o Blob con .name) al proyecto como tomas de TIPO. Los que no son
   * imágenes que Siril lea se rechazan; los nombres se limpian y no pisan a los que ya hay.
   * op.alProgreso(hechas, total, nombre) tras cada archivo (las repetidas también cuentan).
   * op.señal (AbortSignal): parar entre un archivo y el siguiente; lo copiado se queda.
   * op.omitirRepetidas (sí por defecto): una foto con el mismo nombre (ya limpio) y el mismo
   *   tamaño que una que ya está se salta, así importar dos veces la misma carpeta no duplica.
   * → {añadidas: [{original, nombre}], repetidas: [original], rechazadas: [original], cancelado}
   */
  async añadirTomas(id, tipo, archivos, op = {}) {
    if (typeof op === 'function') op = { alProgreso: op };  // forma de E2
    const { alProgreso, señal, omitirRepetidas = true } = op;
    comprobarTipo(tipo);
    await this.obtener(id);
    const existentes = await this.tomas(id, tipo);
    const usados = new Set(existentes.map((t) => t.nombre.toLowerCase()));
    const tamaños = new Map(existentes.map((t) => [t.nombre.toLowerCase(), t.tamaño]));
    const validos = [...archivos].filter((f) => EXTENSIONES.test(f.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const rechazadas = [...archivos].filter((f) => !EXTENSIONES.test(f.name)).map((f) => f.name);
    const añadidas = [], repetidas = [];
    let cancelado = false;
    try {
      for (const [i, f] of validos.entries()) {
        if (señal?.aborted) { cancelado = true; break; }
        const limpio = nombreSeguro(f.name, new Set()).toLowerCase();
        if (omitirRepetidas && tamaños.get(limpio) === f.size) {
          repetidas.push(f.name);
        } else {
          const nombre = nombreSeguro(f.name, usados);
          await this.#a.escribir(`${RAIZ}/${id}/${tipo}/${nombre}`, f);
          tamaños.set(nombre.toLowerCase(), f.size);
          añadidas.push({ original: f.name, nombre });
        }
        alProgreso?.(i + 1, validos.length, f.name);
      }
    } finally {
      if (añadidas.length) await this.#tocar(id);
    }
    return { añadidas, repetidas, rechazadas, cancelado };
  }

  /** El File de una toma, para leer trozos (miniaturas, E5). */
  async archivoToma(id, tipo, nombre) {
    comprobarTipo(tipo);
    if (!nombre || nombre.includes('/') || nombre === '..') throw new ErrorProyecto('no-existe', t('Esa toma no existe.'));
    try {
      return await this.#a.archivo(`${RAIZ}/${id}/${tipo}/${nombre}`);
    } catch (e) {
      if (e.codigo === 'no-existe') throw new ErrorProyecto('no-existe', t('No está la toma «{nombre}».', { nombre }));
      throw e;
    }
  }

  async quitarToma(id, tipo, nombre) { await this.quitarTomas(id, tipo, [nombre]); }

  /** Borra varias tomas de un tipo (E5). Los nombres con "/" no se aceptan. */
  async quitarTomas(id, tipo, nombres) {
    comprobarTipo(tipo);
    if (nombres.some((n) => !n || n.includes('/') || n === '.' || n === '..'))
      throw new ErrorProyecto('no-existe', t('Esa toma no existe.'));
    for (const n of nombres) await this.#a.borrar(`${RAIZ}/${id}/${tipo}/${n}`);
    if (nombres.length) await this.#tocar(id);
  }

  /**
   * Pasa tomas de un tipo a otro (E5: una plana que era oscura). Si en el destino ya hay una
   * con el mismo nombre, se renombra como al importar (2_…).
   * → [{nombre, nuevo}] con el nombre que tiene ahora en el destino.
   */
  async moverTomas(id, de, a, nombres) {
    comprobarTipo(de);
    comprobarTipo(a);
    if (nombres.some((n) => !n || n.includes('/') || n === '.' || n === '..'))
      throw new ErrorProyecto('no-existe', t('Esa toma no existe.'));
    if (de === a || !nombres.length) return nombres.map((n) => ({ nombre: n, nuevo: n }));
    await this.obtener(id);
    const usados = new Set((await this.tomas(id, a)).map((t) => t.nombre.toLowerCase()));
    const r = [];
    try {
      for (const n of nombres) {
        const nuevo = nombreSeguro(n, usados);
        await this.#a.mover(`${RAIZ}/${id}/${de}/${n}`, `${RAIZ}/${id}/${a}/${nuevo}`);
        r.push({ nombre: n, nuevo });
      }
    } finally {
      if (r.length) await this.#tocar(id);
    }
    return r;
  }
}
