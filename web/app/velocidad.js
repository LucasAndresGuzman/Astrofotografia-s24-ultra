// velocidad.js — medir cuántos hilos van mejor en este dispositivo (H5b). Sin DOM: lo usa la
// tarjeta «Velocidad» de Ajustes (vista-velocidad.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// El navegador no deja elegir en qué núcleo corre cada hilo; lo único que se puede ajustar es
// cuántos hay (setcpu). En un móvil con núcleos grandes y pequeños, usarlos todos no siempre es
// lo más rápido: cada bucle espera al hilo que cayó en un núcleo pequeño. Así que se mide:
//   1. una vuelta de calentamiento que no cuenta (V8 aún está optimizando el motor);
//   2. cada número de hilos dos veces, de más a menos y de menos a más. El teléfono se calienta
//      y va frenando: así el que se midió primero a la ida se mide el último a la vuelta, y la
//      media reparte el freno entre todos.
// Se cuenta lo que tardan alinear y apilar las tomas de ejemplo, con el script de siempre.
import { generarScript } from './script-siril.js';

const CLAVE = 'siril-velocidad';
export const TOMAS = 10;          // de las 20 de ejemplo: bastan para medir y caben en el móvil
export const CARPETA = 'velocidad';
/** Diferencias menores que esto no cuentan: es lo que cambia una medida a otra. */
export const MARGEN = 0.05;

/** Los números de hilos que se prueban, de más a menos. Siempre están todos (maximos). */
export function hilosAProbar(maximos) {
  if (!Number.isInteger(maximos) || maximos < 1) return [];
  const l = maximos <= 4 ? Array.from({ length: maximos }, (_, i) => maximos - i)
    : maximos <= 8 ? [maximos, maximos - 1, maximos - 2, Math.floor(maximos / 2), 2]
      : [1, 0.75, 0.5, 0.25].map((f) => Math.round(maximos * f));
  return [...new Set(l)].sort((a, b) => b - a);
}

/** Las vueltas, en orden: calentamiento, ida y vuelta. */
export function vueltas(hilos) {
  if (!hilos.length) return [];
  return [{ hilos: hilos[0], calentar: true }, ...[...hilos, ...[...hilos].reverse()].map((h) => ({ hilos: h, calentar: false }))];
}

/** Medidas [{hilos, alinear, apilar}] (ms) → una fila por número de hilos, de más a menos. */
export function resumirMedidas(medidas) {
  const por = new Map();
  for (const m of medidas) por.set(m.hilos, [...(por.get(m.hilos) ?? []), m]);
  const media = (l, f) => Math.round(l.reduce((s, x) => s + f(x), 0) / l.length);
  return [...por].sort((a, b) => b[0] - a[0]).map(([hilos, l]) => ({
    hilos,
    alinear: media(l, (x) => x.alinear),
    apilar: media(l, (x) => x.apilar),
    total: media(l, (x) => x.alinear + x.apilar),
    pasadas: l.map((x) => Math.round(x.alinear + x.apilar)),
  }));
}

/**
 * El número de hilos que conviene: el más rápido o, si otro con menos hilos queda a menos del
 * MARGEN, ese (tarda igual y trabaja menos). {hilos, total, todos (ms con todos), gana (0..1)}.
 */
export function recomendar(filas) {
  if (!filas.length) return null;
  const mejor = Math.min(...filas.map((f) => f.total));
  const f = filas.filter((x) => x.total <= mejor * (1 + MARGEN)).sort((a, b) => a.hilos - b.hilos)[0];
  const todos = [...filas].sort((a, b) => b.hilos - a.hilos)[0];
  return { hilos: f.hilos, total: f.total, maximos: todos.hilos, todos: todos.total, gana: 1 - f.total / todos.total };
}

export class ErrorVelocidad extends Error {
  constructor(codigo, mensaje, registro = []) { super(mensaje); this.codigo = codigo; this.registro = registro; }
}

/**
 * Mide con el motor (ya ocupado por quien llama). tomas: File[] de tomasDeEjemplo().
 * alPaso({hechas, total, hilos, calentar}) antes de cada vuelta; seguir() false para dejarlo
 * (lanza ErrorVelocidad 'cancelado'). Deja el motor con los hilos que tenía y borra lo suyo.
 */
export async function medir(motor, { tomas, maximos, alPaso = () => {}, seguir = () => true }) {
  const dir = `${motor.carpeta}/${CARPETA}`;
  const antes = (await motor.memoria().catch(() => null))?.hilos ?? maximos;
  const parar = () => { if (!seguir()) throw new ErrorVelocidad('cancelado', 'cancelado'); };
  const mandar = async (linea) => {
    parar();
    const r = await motor.ejecutar(linea);
    parar();
    if (r.estado === 'cancelado') throw new ErrorVelocidad('cancelado', 'cancelado');
    if (r.estado !== 'ok') throw new ErrorVelocidad('comando', linea, r.registro);
    return r.ms ?? 0;
  };
  const medidas = [];
  try {
    await motor.borrar(CARPETA).catch(() => {});
    for (const f of tomas) { parar(); await motor.escribir(`${CARPETA}/lights/${f.name}`, f); }
    const plan = vueltas(hilosAProbar(maximos));
    for (const [i, v] of plan.entries()) {
      parar();
      alPaso({ hechas: i, total: plan.length, ...v });
      // de cero: Siril guarda en process/ las estrellas y las estadísticas ya calculadas
      await mandar(`cd ${dir}`);
      await motor.borrar(`${CARPETA}/process`).catch(() => {});
      const ms = {};
      for (const p of generarScript({ tomas: { lights: tomas.length }, camara: 'rgb', carpeta: dir, voltear: false, hilos: v.hilos }).pasos)
        for (const linea of p.comandos) ms[p.id] = (ms[p.id] ?? 0) + await mandar(linea);
      if (!v.calentar) medidas.push({ hilos: v.hilos, alinear: ms.alinear, apilar: ms.apilar });
    }
  } finally {
    for (const l of ['close', `cd ${motor.carpeta}`, `setcpu ${antes}`]) await motor.ejecutar(l).catch(() => {});
    await motor.borrar(CARPETA).catch(() => {});
  }
  return resumirMedidas(medidas);
}

// ── la última medida, en este navegador ──────────────────────────────────────

export function guardarMedida(m, almacen = globalThis.localStorage) {
  try { almacen?.setItem(CLAVE, JSON.stringify(m)); } catch { /* solo esta visita */ }
  return m;
}

/** {fecha, tomas, maximos, filas} o null (nada, roto, o de un motor con otros hilos). */
export function leerMedida(maximos = null, almacen = globalThis.localStorage) {
  try {
    const m = JSON.parse(almacen?.getItem(CLAVE) ?? 'null');
    const num = (x) => Number.isFinite(x) && x >= 0;
    if (!Array.isArray(m?.filas) || !m.filas.length || !num(m.maximos)) return null;
    if (!m.filas.every((f) => Number.isInteger(f.hilos) && num(f.alinear) && num(f.apilar) && num(f.total) && Array.isArray(f.pasadas) && f.pasadas.every(num))) return null;
    return maximos === null || m.maximos === maximos ? m : null;
  } catch {
    return null;
  }
}

/** Para el informe: «8 hilos 3.60 s (1.20 + 2.40; pasadas 3.50 y 3.70) · 6 hilos …» */
export function textoMedida(m) {
  const s = (ms) => (ms / 1000).toFixed(2);
  return `${m.tomas} tomas de ejemplo, alinear + apilar: ` + m.filas.map((f) =>
    `${f.hilos} ${f.hilos === 1 ? 'hilo' : 'hilos'} ${s(f.total)} s (${s(f.alinear)} + ${s(f.apilar)}; pasadas ${f.pasadas.map(s).join(' y ')})`).join(' · ') +
    ` · recomendado ${recomendar(m.filas).hilos} de ${m.maximos}`;
}
