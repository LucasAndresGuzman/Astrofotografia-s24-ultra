// consola.js — la lógica de la consola y del editor de scripts (H4), sin DOM.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Leer un script como lo lee Siril (execute_script y parse_line), revisarlo antes de ejecutarlo,
// completar comandos, recordar los escritos y deshacer los ajustes que un script deje cambiados.
// La lista de comandos (comandos-siril.js) pesa: la vista la carga al abrirse y la pasa aquí.
import { t } from './idioma.js';

/** Las palabras de una línea, como parse_line de Siril: unas comillas al empezar la palabra la
 *  llevan hasta las siguientes; en medio («-title="a b"») no agrupan. */
export function partirLinea(linea) {
  const r = [];
  let i = 0;
  const blanco = (c) => c === ' ' || c === '\t';
  while (i < linea.length) {
    while (blanco(linea[i])) i++;
    if (i >= linea.length) break;
    const comilla = linea[i] === '"' || linea[i] === "'" ? linea[i++] : null;
    let j = i + 1;
    while (j < linea.length && (comilla ? linea[j] !== comilla : !blanco(linea[j]))) j++;
    if (i < linea.length) r.push(linea.slice(i, j));
    i = j + 1;
  }
  return r;
}

/** Las líneas de un script: [{n (desde 1), texto, comentario}], sin las vacías. */
export function leerScript(texto) {
  return String(texto).replace(/^\ufeff/, '').split(/\r\n|\r|\n/)
    .map((l, i) => ({ n: i + 1, texto: l.trim() }))
    .filter((l) => l.texto)
    .map((l) => ({ ...l, comentario: l.texto.startsWith('#') }));
}

/** «exit» acaba el script: en siril-cli cierra el programa, y aquí cerraría el motor. */
export const esFin = (linea) => /^exit$/i.test(partirLinea(linea)[0] ?? '');

// los que aquí no tienen sentido: Python y el apilado en vivo, que además bloquea los demás
const SIN_PYTHON = new Set(['pyscript', 'reloadscripts']);
const EN_VIVO = new Set(['start_ls', 'livestack', 'stop_ls']);

export function buscarComando(nombre, comandos) {
  const n = String(nombre ?? '').toLowerCase();
  return comandos.find((c) => c[0].toLowerCase() === n) ?? null;
}

/** Cuántas letras hay que cambiar para ir de a a b (distancia de edición). */
function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const otra = [i];
    for (let j = 1; j <= b.length; j++)
      otra[j] = Math.min(fila[j] + 1, otra[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = otra;
  }
  return fila[b.length];
}

function parecido(nombre, comandos) {
  const n = nombre.toLowerCase();
  const [d, c] = comandos.map((x) => [distancia(n, x[0].toLowerCase()), x[0]]).sort((a, b) => a[0] - b[0])[0] ?? [99];
  return d <= Math.max(1, Math.floor(n.length / 3)) ? c : null;
}

/** Por qué no se puede ejecutar una línea, o null. Solo lo que Siril rechazaría seguro. */
export function problema(linea, comandos) {
  const [nombre, ...args] = partirLinea(linea);
  if (!nombre || nombre.startsWith('#')) return null;
  const c = buscarComando(nombre, comandos);
  if (!c) {
    const p = parecido(nombre, comandos);
    return p ? t('«{x}» no es un comando de Siril. ¿Querías «{p}»?', { x: nombre, p }) : t('«{x}» no es un comando de Siril.', { x: nombre });
  }
  if (SIN_PYTHON.has(c[0])) return t('«{x}» necesita Python, que aquí no hay.', { x: c[0] });
  if (EN_VIVO.has(c[0])) return t('«{x}» es del apilado en vivo, que aquí no hay.', { x: c[0] });
  if (!c[3]) return t('«{x}» solo existe en el programa de escritorio.', { x: c[0] });
  if (args.length < c[1]) return t('A «{x}» le faltan datos. Uso: {uso}', { x: c[0], uso: c[2] });
  return null;
}

/** Los problemas de un script antes de ejecutarlo: [{n, texto}]. */
export function revisarScript(texto, comandos) {
  const r = [];
  for (const l of leerScript(texto)) {
    const p = l.comentario ? null : problema(l.texto, comandos);
    if (p) r.push({ n: l.n, texto: p });
    if (!l.comentario && esFin(l.texto)) break;   // lo de después no se ejecuta
  }
  return r;
}

/**
 * Lo que puede seguir a lo escrito antes del cursor: comandos, opciones del comando (salen de su
 * uso) o archivos de la carpeta. {desde, opciones}: cada opción sustituye texto[desde…cursor].
 */
export function completar(texto, cursor, comandos, archivos = [], max = 40) {
  const antes = texto.slice(0, cursor);
  const desde = antes.search(/\S*$/);
  const escrito = antes.slice(desde);
  const previas = antes.slice(0, desde).trim();
  if (previas.startsWith('#') || escrito.startsWith('#')) return { desde, opciones: [] };
  const empieza = (x) => x.toLowerCase().startsWith(escrito.toLowerCase()) && x !== escrito;
  if (!previas) {
    const sirve = (c) => c[3] && !SIN_PYTHON.has(c[0]) && !EN_VIVO.has(c[0]);
    return { desde, opciones: escrito ? comandos.filter((c) => sirve(c) && empieza(c[0])).map((c) => c[0]).slice(0, max) : [] };
  }
  const c = buscarComando(partirLinea(previas)[0], comandos);
  if (escrito.startsWith('-')) {
    const puestas = new Set(partirLinea(previas).slice(1).map((x) => x.replace(/=.*/, '=')));
    const ops = [...new Set((c?.[2].match(/(?<![\w-])-[a-z][\w-]*=?/gi) ?? []))];
    return { desde, opciones: ops.filter((o) => empieza(o) && !puestas.has(o)).slice(0, max) };
  }
  // un nombre con espacios necesita comillas alrededor: Siril no las admite en medio
  return { desde, opciones: c && escrito ? archivos.filter(empieza).map((a) => (/\s/.test(a) ? `"${a}"` : a)).slice(0, max) : [] };
}

/** Lo que tienen en común las opciones: con el tabulador se escribe eso. */
export function prefijoComun(opciones) {
  if (!opciones.length) return '';
  let p = opciones[0];
  for (const o of opciones) while (!o.toLowerCase().startsWith(p.toLowerCase())) p = p.slice(0, -1);
  return p;
}

/** Los comandos escritos, para volver a ellos con las flechas. */
export class Historial {
  #lineas;
  #i;
  #borrador = '';
  constructor(lineas = [], max = 100) {
    this.max = max;
    this.#lineas = (Array.isArray(lineas) ? lineas : []).filter((l) => typeof l === 'string').slice(-max);
    this.#i = this.#lineas.length;
  }
  get lineas() { return [...this.#lineas]; }
  añadir(linea) {
    if (linea && linea !== this.#lineas.at(-1)) this.#lineas.push(linea);
    if (this.#lineas.length > this.max) this.#lineas.shift();
    this.#i = this.#lineas.length;
    this.#borrador = '';
  }
  /** paso −1: el anterior; +1: el siguiente, hasta lo que se estaba escribiendo. null si no hay más. */
  mover(paso, actual) {
    const i = this.#i + paso;
    if (i < 0 || i > this.#lineas.length) return null;
    if (this.#i === this.#lineas.length) this.#borrador = actual;
    this.#i = i;
    return i === this.#lineas.length ? this.#borrador : this.#lineas[i];
  }
}

// ── Ajustes de Siril ────────────────────────────────────────────────────────
// Un script puede cambiar ajustes (setext, set16bits, setcompress…) que en siril-cli se quedan en
// ese programa. Aquí el motor lo comparten todas las pantallas: al soltarlo hay que dejarlo igual.

/** De las líneas que escribe «get -a» a {clave: valor}. La carpeta no es un ajuste. */
export function leerAjustesSiril(lineas) {
  const r = {};
  for (const l of lineas) {
    const m = /^(\w+\.\w+) =(?: (.*))?$/.exec(String(l?.texto ?? l).trim());
    if (m && m[1] !== 'core.wd') r[m[1]] = m[2] ?? '';
  }
  return r;
}

/** Los «set» que devuelven los ajustes de despues a como estaban en antes. */
export function restaurarAjustes(antes, despues) {
  return Object.entries(antes).filter(([k, v]) => k in despues && despues[k] !== v).map(([k, v]) => `set ${k}=${v}`);
}

/** Si una línea puede cambiar ajustes. */
export const cambiaAjustes = (linea) => /^\s*set/i.test(linea);

/** Nombre de archivo de un script: «Mi script» → «Mi script.ssf»; null si no queda nada. */
export function nombreScript(nombre) {
  const n = String(nombre ?? '').normalize('NFC').replace(/\.ssf$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '').trim().slice(0, 60).trim();
  return n ? `${n}.ssf` : null;
}
