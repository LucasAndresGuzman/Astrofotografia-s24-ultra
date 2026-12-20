// historial.prueba.js — pruebas de la pila de deshacer (G6): comandos y lectura del registro.
// tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import { comandosDeshacer, comandosRehacer, comandosActivar, leerHistorial, leerDeshecho } from '../app/historial.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(fn, codigo, que) {
  try { fn(); } catch (e) { if (e.codigo === codigo) return; throw new Error(`${que}: ${e.codigo ?? e.message}`); }
  throw new Error(`${que}: no falló`);
}

// registros de verdad de siril-cli con el parche 0016 (iguales en el motor wasm, tools/test-historial-web.sh)
const HISTORIA = `Running command: history
History (on): 1 step(s) to undo, 5 to redo.
Undo 1: Automatic gradient removal (multiscale)
Redo 1: Est. deconv kernel (from stars)
Redo 2: Mult. RL deconv: alpha=0.00, iters=10, no reg
Redo 3: NL-Bayes denoise (mod=0.800, CC enabled)
Redo 4: Asinh Transformation: (stretch=  50.0, bp=0.00000)
Redo 5: Color saturation 50%, threshold 1.00`;
const DESHACER = `Running command: undo
Undo: Color saturation 50%, threshold 1.00
Undo: Asinh Transformation: (stretch=  50.0, bp=0.00000)`;

export const casos = {
  'comandos': () => {
    igual(comandosDeshacer(), ['undo'], 'deshacer 1');
    igual(comandosDeshacer(5), ['undo 5'], 'deshacer 5');
    igual(comandosRehacer(2), ['redo 2'], 'rehacer 2');
    igual(comandosActivar(), ['history on'], 'activar');
    igual(comandosActivar(false), ['history off'], 'apagar');
    falla(() => comandosDeshacer(0), 'valor-no-valido', '0 pasos');
    falla(() => comandosRehacer(1.5), 'valor-no-valido', 'pasos no enteros');
  },
  'lectura del registro de Siril': () => {
    igual(leerHistorial(HISTORIA.split('\n')), {
      activo: true, deshacer: ['Automatic gradient removal (multiscale)'],
      rehacer: ['Est. deconv kernel (from stars)', 'Mult. RL deconv: alpha=0.00, iters=10, no reg', 'NL-Bayes denoise (mod=0.800, CC enabled)',
        'Asinh Transformation: (stretch=  50.0, bp=0.00000)', 'Color saturation 50%, threshold 1.00'], completo: true }, 'history');
    igual(leerHistorial(['History (off): 0 step(s) to undo, 0 to redo.']), { activo: false, deshacer: [], rehacer: [], completo: true }, 'apagado');
    igual(leerHistorial(['nada']), null, 'sin history');
    igual(leerDeshecho(DESHACER.split('\n')), { deshechos: ['Color saturation 50%, threshold 1.00', 'Asinh Transformation: (stretch=  50.0, bp=0.00000)'], rehechos: [] }, 'undo 2');
    igual(leerDeshecho(['Redo: Asinh Transformation: (stretch=  50.0, bp=0.00000)']), { deshechos: [], rehechos: ['Asinh Transformation: (stretch=  50.0, bp=0.00000)'] }, 'redo');
    igual(leerDeshecho(['Cannot undo 3 step(s): only 1 in the history.', "Error in line 5 ('undo'): generic error."]),
      { error: 'Cannot undo 3 step(s): only 1 in the history.' }, 'no hay tantos');
    igual(leerDeshecho(['Wrong number of steps: x']), { error: 'Wrong number of steps: x' }, 'número raro');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, caso] of Object.entries(casos)) {
    try {
      await caso();
      r.push({ nombre, ok: true });
    } catch (e) {
      r.push({ nombre, ok: false, error: e.message });
    }
  }
  return r;
}
