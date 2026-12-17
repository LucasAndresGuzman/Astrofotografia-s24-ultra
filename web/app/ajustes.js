// ajustes.js — ajustes de procesado (E13): hilos, memoria para apilar, resolución, 16/32 bits
// y borrar los intermedios. Sin DOM: lo usan la vista de ajustes y la de procesar.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Se guardan en localStorage (son de este navegador, no de un proyecto) y llegan a Siril en el
// paso «Preparar» de cada procesado: setcpu, setmem y set16bits/set32bits van siempre, con el
// valor elegido o el de por defecto, porque el motor sigue vivo entre procesados y recuerda lo
// que se le dijo la vez anterior.
import { ESCALAS } from './script-siril.js';

const CLAVE = 'siril-ajustes';

export const MEMORIA = Object.freeze({ min: 0.1, max: 0.9, paso: 0.05 });   // fracción de la memoria libre

export const AJUSTES_DEFECTO = Object.freeze({
  hilos: null,              // null: todos los que tenga el motor
  memoria: 0.9,             // fracción de la memoria libre para apilar (la de Siril por defecto)
  escala: 1,                // resolución de procesado: 1, 0,5 o 0,25
  bits: 32,                 // profundidad de los intermedios y del resultado
  borrarIntermedios: true,  // borrar process/ al terminar bien
});

export const ESCALA_NOMBRE = { 1: 'completa', 0.5: 'mitad', 0.25: 'un cuarto' };

/** Ajustes válidos a partir de lo que sea (lo guardado puede ser viejo o estar roto). */
export function normalizarAjustes(a) {
  const o = { ...AJUSTES_DEFECTO };
  if (!a || typeof a !== 'object') return o;
  if (Number.isInteger(a.hilos) && a.hilos >= 1 && a.hilos <= 256) o.hilos = a.hilos;
  if (Number.isFinite(a.memoria)) {
    const m = Math.round(a.memoria / MEMORIA.paso) * MEMORIA.paso;
    o.memoria = Number(Math.min(MEMORIA.max, Math.max(MEMORIA.min, m)).toFixed(2));
  }
  if (ESCALAS.includes(a.escala)) o.escala = a.escala;
  if (a.bits === 16 || a.bits === 32) o.bits = a.bits;
  if (typeof a.borrarIntermedios === 'boolean') o.borrarIntermedios = a.borrarIntermedios;
  return o;
}

export function leerAjustes(almacen = globalThis.localStorage) {
  try {
    return normalizarAjustes(JSON.parse(almacen?.getItem(CLAVE) ?? 'null'));
  } catch {
    return normalizarAjustes(null);
  }
}

export function guardarAjustes(a, almacen = globalThis.localStorage) {
  const o = normalizarAjustes(a);
  try { almacen?.setItem(CLAVE, JSON.stringify(o)); } catch { /* sin almacenamiento: solo esta visita */ }
  for (const f of oyentes) f(o);
  return o;
}

const oyentes = new Set();
export function alCambiarAjustes(f) { oyentes.add(f); }

/** Hilos que se piden: los elegidos, sin pasar de los que tiene el motor (otro dispositivo). */
export function hilosEfectivos(a, maximos) {
  if (!maximos) return a.hilos;
  return a.hilos === null ? maximos : Math.min(a.hilos, maximos);
}

/**
 * Opciones de generarScript (script-siril.js) que salen de los ajustes. maximos: hilos del
 * motor al arrancar (null si no se saben: entonces no se manda setcpu con «todos»).
 */
export function opcionesScript(a, maximos = null) {
  return {
    hilos: hilosEfectivos(a, maximos),
    memoria: a.memoria,
    modoBits: a.bits,
    bits32: a.bits === 32,
    escala: a.escala,
  };
}

/** Pinta el resumen en un elemento: cada parte sin cortes de línea (el texto es el mismo). */
export function pintarResumen(el, texto) {
  const partes = texto.split(' · ');
  el.replaceChildren(...partes.flatMap((p, i) => [
    ...(i ? [' · '] : []),
    Object.assign(document.createElement('span'), { className: 'sin-corte', textContent: p }),
  ]));
}

/** «8 hilos · 90 % de memoria · resolución completa · 32 bits» */
export function resumirAjustes(a, maximos = null) {
  const h = hilosEfectivos(a, maximos);
  return [
    h === null ? 'todos los hilos' : `${h} ${h === 1 ? 'hilo' : 'hilos'}`,
    `${Math.round(a.memoria * 100)} % de memoria`,
    `resolución ${ESCALA_NOMBRE[a.escala]}`,
    `${a.bits} bits`,
    a.borrarIntermedios ? null : 'se guardan los intermedios',
  ].filter(Boolean).join(' · ');
}
