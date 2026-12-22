// historial.prueba.js — pruebas de la pila de deshacer (G6): comandos y lectura del registro.
// tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import { comandosDeshacer, comandosRehacer, comandosActivar, leerHistorial, leerDeshecho, PilaAjustes, cambiosEntre } from '../app/historial.js';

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
  'deshacer en Editar: la pila de ajustes (G6b)': () => {
    const e = (estirado, fuerza, nitidez = 'no', calibracion = 'no') => ({
      metodos: { fondo: 'no', nitidez, estirado },
      valores: { fondo: { no: {} }, nitidez: { no: {}, rl: { iters: 10 } }, estirado: { auto: {}, asinh: { fuerza } } },
      calibracion,
    });
    const p = new PilaAjustes(e('auto', 50));
    igual([p.cuantos, p.deshacer(), p.rehacer()], [{ deshacer: 0, rehacer: 0 }, null, null], 'vacía');
    igual(p.anotar(e('auto', 50)), false, 'lo mismo no es un cambio');
    const estados = [e('asinh', 50), e('asinh', 126), e('asinh', 126, 'rl'), e('asinh', 126, 'rl', 'pcc'), e('auto', 126, 'rl', 'pcc')];
    for (const x of estados) p.anotar(x);
    igual(p.cuantos, { deshacer: 5, rehacer: 0 }, 'cinco cambios');
    const deshechos = [1, 2, 3, 4, 5].map(() => p.deshacer());
    igual(deshechos, [estados[3], estados[2], estados[1], estados[0], e('auto', 50)], 'cinco deshacer, del último al primero');
    igual([p.deshacer(), p.cuantos], [null, { deshacer: 0, rehacer: 5 }], 'no hay más que deshacer');
    igual([p.rehacer(), p.rehacer()], [estados[0], estados[1]], 'rehacer');
    // la copia que devuelve no es la de la pila
    const x = p.actual;
    x.valores.estirado.asinh.fuerza = 1;
    igual(p.actual, estados[1], 'copias, no referencias');
    // un cambio nuevo borra lo que había para rehacer
    p.anotar(e('ght', 126));
    igual(p.cuantos, { deshacer: 3, rehacer: 0 }, 'cambio nuevo tras deshacer');
    // cancelar la nitidez: el paso se sustituye; si vuelve a ser el anterior, se funde
    p.anotar(e('ght', 126, 'rl'));
    p.sustituir(e('ght', 126, 'no'));
    igual([p.cuantos, p.actual], [{ deshacer: 3, rehacer: 0 }, e('ght', 126)], 'cancelar funde con el anterior');
    p.anotar(e('ght', 126, 'rl'));
    p.sustituir(e('ght', 300, 'no'));
    igual(p.cuantos, { deshacer: 4, rehacer: 0 }, 'cancelar con otro estado lo deja como paso');
    // tope de pasos
    const q = new PilaAjustes(e('auto', 0), 3);
    for (let i = 1; i <= 6; i++) q.anotar(e('asinh', i));
    igual([q.cuantos, [1, 2, 3].map(() => q.deshacer().valores.estirado.asinh.fuerza)], [{ deshacer: 3, rehacer: 0 }, [5, 4, 3]], 'recuerda los últimos max');
    // qué tarjetas cambian
    igual(cambiosEntre(e('asinh', 50), e('asinh', 126)), ['estirado'], 'un deslizador');
    igual(cambiosEntre(e('auto', 50), e('auto', 126)), [], 'valores de otro método: no se ve');
    igual(cambiosEntre(e('auto', 50), e('asinh', 50, 'rl', 'pcc')), ['pcc', 'nitidez', 'estirado'], 'varios');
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
