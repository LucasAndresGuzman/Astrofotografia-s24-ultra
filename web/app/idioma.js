// idioma.js — la interfaz en español o en inglés (E15), sin dependencias del DOM salvo
// traducirDom().
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Al estilo de gettext: el texto en español es la clave y textos-en.js da su traducción. Así el
// español sigue escrito tal cual en el HTML y en el código, y lo que falte por traducir sale en
// español (la prueba de textos lo detecta). Variables con llaves: t('Importadas {n} fotos', {n}).
//
// El idioma se elige en Ajustes (automático, español o inglés) y se guarda en localStorage;
// automático es español si el navegador lo prefiere y si no, inglés. Cambiarlo recarga la
// página: el HTML se traduce una vez al arrancar (traducirDom) y lo que pinta el código ya
// sale en el idioma bueno.
import { EN } from './textos-en.js';

export const IDIOMAS = ['es', 'en'];
const CLAVE = 'siril-idioma';

let actual = 'es';

/** 'es' o 'en' según los idiomas del navegador (el primero que sea uno de los dos). */
export function idiomaNavegador(preferidos = globalThis.navigator?.languages ?? []) {
  for (const l of preferidos) {
    const c = String(l).toLowerCase().slice(0, 2);
    if (IDIOMAS.includes(c)) return c;
  }
  return preferidos.length ? 'en' : 'es';
}

/** Lo elegido en Ajustes: 'es', 'en' o null (automático). */
export function idiomaElegido(almacen = globalThis.localStorage) {
  try {
    const v = almacen?.getItem(CLAVE);
    return IDIOMAS.includes(v) ? v : null;
  } catch {
    return null;
  }
}

export function guardarIdioma(v, almacen = globalThis.localStorage) {
  try {
    if (IDIOMAS.includes(v)) almacen.setItem(CLAVE, v);
    else almacen.removeItem(CLAVE);
  } catch { /* sin localStorage: solo esta vez */ }
}

/** Fija el idioma de t(). Sin argumento: el elegido o, si es automático, el del navegador. */
export function ponerIdioma(v = idiomaElegido() ?? idiomaNavegador()) {
  actual = IDIOMAS.includes(v) ? v : 'es';
  return actual;
}

export function idioma() { return actual; }

// En la página, el idioma queda puesto al cargar este módulo, antes que los que lo importan
// (algunos preparan textos al cargarse). En Node (pruebas) se queda en español: Node también
// tiene navigator.languages.
if (globalThis.document) ponerIdioma();

/** Locale para números y fechas (toLocaleString). */
export function locale() { return actual === 'en' ? 'en-GB' : 'es-ES'; }

const llaves = (texto, vars) => (vars ? texto.replace(/\{([\p{L}\d_]+)\}/gu, (m, k) => (k in vars ? String(vars[k]) : m)) : texto);

/**
 * El texto en el idioma actual, con las {variables} puestas. Una misma palabra con dos sentidos
 * lleva contexto tras «|» ('luz|una' frente a 'luz'): en español el contexto no se ve.
 */
export function t(texto, vars) {
  const traducido = actual === 'en' ? EN[texto] : undefined;
  return llaves(traducido ?? texto.replace(/\|[^|]*$/, ''), vars);
}

/** Singular o plural: tn(n, '{n} foto', '{n} fotos'). {n} es n. */
export function tn(n, uno, varios, vars = {}) {
  return t(n === 1 ? uno : varios, { n, ...vars });
}

/** Texto normalizado para buscarlo en el diccionario: espacios seguidos como uno. */
export const normalizar = (s) => s.replace(/\s+/g, ' ').trim();

const ATRIBUTOS = ['title', 'aria-label', 'placeholder', 'alt'];

/**
 * Traduce el HTML ya escrito: los nodos de texto y los atributos title, aria-label,
 * placeholder y alt cuyo texto (con los espacios normalizados) esté en el diccionario.
 * Respeta translate="no" (nombres de proyectos y de archivos, registros de Siril).
 */
export function traducirDom(raiz = globalThis.document?.body) {
  if (actual === 'es' || !raiz) return 0;
  let n = 0;
  const dentro = (el) => !el?.closest?.('[translate="no"], script, style, pre, code');
  const doc = raiz.ownerDocument ?? raiz;
  const paseo = doc.createTreeWalker(raiz, 4 /* NodeFilter.SHOW_TEXT */);
  for (let nodo = paseo.nextNode(); nodo; nodo = paseo.nextNode()) {
    const texto = normalizar(nodo.nodeValue);
    if (!texto || !(texto in EN) || !dentro(nodo.parentElement)) continue;
    const [, antes, , despues] = /^(\s*)([\s\S]*?)(\s*)$/.exec(nodo.nodeValue);
    nodo.nodeValue = `${antes}${EN[texto]}${despues}`;
    n++;
  }
  for (const el of raiz.querySelectorAll(ATRIBUTOS.map((a) => `[${a}]`).join(','))) {
    if (!dentro(el)) continue;
    for (const a of ATRIBUTOS) {
      const v = el.getAttribute(a);
      if (v && normalizar(v) in EN) { el.setAttribute(a, EN[normalizar(v)]); n++; }
    }
  }
  if (doc.documentElement) doc.documentElement.lang = actual;
  return n;
}
