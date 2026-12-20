// historial.js — la pila de deshacer de Siril (G6): comandos y lectura del registro.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarlo en Node. Siril guarda el estado de la imagen antes de cada proceso
// (undo_save_state, en archivos de intercambio) y lo recupera exacto, como el botón de
// deshacer de la interfaz gráfica. En scripts estaba apagado y no había comandos: el parche
// 0016 añade
//   history on|off   activa la pila en scripts (apagada por defecto: cada paso es una copia
//                    entera de la imagen); apagarla, o cargar otra imagen, la vacía
//   history          lista los pasos: «Undo 1: …» (el más antiguo primero), «Redo 1: …» (el
//                    siguiente primero)
//   undo [n], redo [n]  n pasos (1 por defecto); si no hay tantos, no hace nada y da error
// Ojo: makepsf también cuenta como un paso, aunque no cambie la imagen (igual en la interfaz).
//   comandosDeshacer(n), comandosRehacer(n) → líneas de Siril
//   leerHistorial(lineas) → {activo, deshacer: [textos], rehacer: [textos]} o null
//   leerDeshecho(lineas)  → {deshechos: [textos], rehechos: [textos]} o {error}

export class ErrorHistorial extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function pasos(n) {
  if (!(Number.isInteger(n) && n >= 1 && n <= 1000)) throw new ErrorHistorial('valor-no-valido', 'pasos: entero entre 1 y 1000');
  return n === 1 ? '' : ` ${n}`;
}

export const comandosDeshacer = (n = 1) => [`undo${pasos(n)}`];
export const comandosRehacer = (n = 1) => [`redo${pasos(n)}`];
export const comandosActivar = (activo = true) => [`history ${activo ? 'on' : 'off'}`];

/** Lo que escribe «history» sin argumentos. */
export function leerHistorial(lineas) {
  const texto = lineas.join('\n');
  const m = /History \((on|off)\): (\d+) step\(s\) to undo, (\d+) to redo/.exec(texto);
  if (!m) return null;
  const lista = (que) => [...texto.matchAll(new RegExp(`^${que} (\\d+): (.*)$`, 'gm'))]
    .sort((a, b) => a[1] - b[1]).map((x) => x[2].trim());
  const deshacer = lista('Undo');
  const rehacer = lista('Redo');
  return { activo: m[1] === 'on', deshacer, rehacer, completo: deshacer.length === Number(m[2]) && rehacer.length === Number(m[3]) };
}

/** Lo que escriben «undo» y «redo»: los pasos que se deshicieron o rehicieron, en orden. */
export function leerDeshecho(lineas) {
  const texto = lineas.join('\n');
  const e = /(Cannot (?:undo|redo) \d+ step\(s\): only \d+ in the history\.|Wrong number of steps[^\n]*)/.exec(texto);
  if (e) return { error: e[1].trim() };
  return {
    deshechos: [...texto.matchAll(/^Undo: (.*)$/gm)].map((x) => x[1].trim()),
    rehechos: [...texto.matchAll(/^Redo: (.*)$/gm)].map((x) => x[1].trim()),
  };
}
