// ajustes.js — ajustes de procesado (E13): hilos, memoria para apilar, resolución, 16/32 bits
// y borrar los intermedios. Sin DOM: lo usan la vista de ajustes y la de procesar.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Se guardan en localStorage (son de este navegador, no de un proyecto) y llegan a Siril en el
// paso «Preparar» de cada procesado: setcpu, setmem y set16bits/set32bits van siempre, con el
// valor elegido o el de por defecto, porque el motor sigue vivo entre procesados y recuerda lo
// que se le dijo la vez anterior.
//
// El límite de memoria del motor (E14) no es un comando de Siril: la página se lo pone al
// motor (motor.limitarMemoria) al arrancar y cada vez que cambia. Por defecto sale de la RAM
// del dispositivo (navigator.deviceMemory).
import { ESCALAS } from './script-siril.js';
import { t, tn } from './idioma.js';

const CLAVE = 'siril-ajustes';

export const MEMORIA = Object.freeze({ min: 0.1, max: 0.9, paso: 0.05 });   // fracción de la memoria libre

export const AJUSTES_DEFECTO = Object.freeze({
  hilos: null,              // null: todos los que tenga el motor
  memoria: 0.9,             // fracción de la memoria libre para apilar (la de Siril por defecto)
  escala: 1,                // resolución de procesado: 1, 0,5 o 0,25
  bits: 32,                 // profundidad de los intermedios y del resultado
  borrarIntermedios: true,  // borrar process/ al terminar bien
  limite: null,             // límite de memoria del motor en MB; null: automático (E14)
});

// Límites que se pueden elegir a mano (MB). wasm32 llega a 4 GB, pero Siril de 32 bits no
// pasa de 1900 MB por operación y el navegador necesita su parte.
export const LIMITES = [1024, 2048, 3072];
const LIMITE_MIN = 256, LIMITE_MAX = 3072, LIMITE_SIN_DATO = 1024;

export const ESCALA_NOMBRE = { 1: t('completa'), 0.5: t('mitad'), 0.25: t('un cuarto') };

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
  if (LIMITES.includes(a.limite)) o.limite = a.limite;
  return o;
}

/**
 * Límite automático de la memoria del motor, en MB, con la RAM del dispositivo en GB
 * (navigator.deviceMemory: Chrome la redondea a una potencia de 2; solo en https). Un cuarto
 * de la RAM, entre 256 MB y 3 GB: el sistema, el navegador y las otras apps necesitan el
 * resto, y en Android la pestaña que se pasa es la primera que se cierra. Sin el dato
 * (Firefox, Safari): 1 GB.
 */
export function limiteAutomatico(gb) {
  if (!(Number.isFinite(gb) && gb > 0)) return LIMITE_SIN_DATO;
  return Math.min(LIMITE_MAX, Math.max(LIMITE_MIN, Math.round((gb * 1024) / 4)));
}

/** {mb, automatico, gb}: el límite que se le pone al motor con estos ajustes. */
export function limiteEfectivo(a, gb = globalThis.navigator?.deviceMemory) {
  const automatico = a.limite === null;
  return { mb: automatico ? limiteAutomatico(gb) : a.limite, automatico, gb: Number.isFinite(gb) ? gb : null };
}

/** «2048 MB (automático: 8 GB de RAM)», «1024 MB (elegido)». */
export function describirLimite(l) {
  if (!l.automatico) return t('{mb} MB (elegido)', l);
  return l.gb ? t('{mb} MB (automático: {gb} GB de RAM)', l) : t('{mb} MB (automático: el navegador no dice la RAM)', l);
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
    h === null ? t('todos los hilos') : tn(h, '{n} hilo', '{n} hilos'),
    t('{p} % de memoria', { p: Math.round(a.memoria * 100) }),
    t('resolución {escala}', { escala: ESCALA_NOMBRE[a.escala] }),
    `${a.bits} bits`,
    a.borrarIntermedios ? null : t('se guardan los intermedios'),
  ].filter(Boolean).join(' · ');
}

/**
 * Le dice al motor cuánto disco queda (E14), antes de procesar: Siril lo comprueba antes de
 * escribir una secuencia y en wasm no lo sabe por sí mismo. Solo con OPFS; sin el dato o con
 * un motor que no lo admite, nada.
 */
export async function espacioLibre(motor) {
  if (motor?.almacenamiento !== 'opfs' || !motor.espacioLibre) return;
  await motor.espacioLibre().catch(() => {});
}
