// motor-compartido.js — un solo motor de Siril para toda la interfaz (E8). Lo usa un trabajo a
// la vez (apilar en W10 o procesar un proyecto en E8): el que lo ocupa recibe el registro y el
// progreso del motor; sin dueño van a los manejadores por defecto (el registro de W10).
// SPDX-License-Identifier: GPL-3.0-or-later

let motor = null;
let dueño = null;
let porDefecto = {};
const esperando = [];
const oyentes = new Set();
let callados = 0;

const avisar = () => { for (const f of oyentes) f(dueño); };

/** Lo llama app.js cuando el motor arranca. porDefecto: {registro, progreso} sin dueño. */
export function ponerMotor(m, manejadores = {}) {
  motor = m;
  porDefecto = manejadores;
  m.alRegistro = (e) => { if (!callados) (dueño?.registro ?? porDefecto.registro)?.(e); };
  m.alProgreso = (e) => { if (!callados) (dueño?.progreso ?? porDefecto.progreso)?.(e); };
  for (const f of esperando.splice(0)) f(m);
  avisar();
}

export const motorActual = () => motor;
export const motorListo = () => (motor ? Promise.resolve(motor) : new Promise((r) => esperando.push(r)));

/** trabajo: {nombre, registro(e), progreso(e)}. Devuelve false si otro lo está usando. */
export function ocupar(trabajo) {
  if (dueño && dueño !== trabajo) return false;
  dueño = trabajo;
  avisar();
  return true;
}

export function soltar(trabajo) {
  if (dueño !== trabajo) return;
  dueño = null;
  avisar();
}

/** Lo que fn() mande al motor no sale en ningún registro ni progreso (H4). Vale también si otro
 *  trabajo manda comandos detrás: los suyos llegan cuando los de fn() ya respondieron. */
export async function enSilencio(fn) {
  callados++;
  try { return await fn(); } finally { callados--; }
}

export const ocupadoPor = () => dueño;
/** fn(dueño) cada vez que el motor llega o cambia de dueño. */
export function alCambiar(fn) { oyentes.add(fn); }
