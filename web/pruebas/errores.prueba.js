// errores.prueba.js — pruebas de la explicación de fallos (E15): las frases reales del registro
// de Siril y del navegador dan la causa correcta; lo que no se reconoce da null.
// tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { CAUSAS, explicarFallo, ayudaFallo } from '../app/errores.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
const reg = (...lineas) => lineas.map((texto) => ({ texto }));
const causa = (f) => explicarFallo(f)?.causa ?? null;

const casos = {
  'registro de Siril: cada causa con frases reales'() {
    const ejemplos = {
      disco: 'Not enough free disk space to perform this operation: 500.0 MiB available for 686.7 MiB needed (missing 186.7 MiB)',
      memoria: 'stacking: not enough memory to do this operation (750 MiB required per image, 400 MiB considered available)',
      motor: 'RuntimeError: memory access out of bounds',
      'pocas-tomas': 'Cannot create sequence r_light. Need at least 2 frames to be usable in Siril.',
      estrellas: 'Could not find an image that aligns more than itself, aborting',
      'tamaños': 'Dark image is not the same size, not using (4000x3000)',
      formato: 'Error opening image IMG_0001.HEIC: file not found or not supported.',
    };
    for (const [c, linea] of Object.entries(ejemplos)) igual(causa({ registro: reg('Reading sequence…', linea) }), c, c);
    igual(CAUSAS.map((c) => c.causa).sort(), Object.keys(ejemplos).sort(), 'todas las causas tienen ejemplo');
  },

  'más frases de alineación y de memoria'() {
    igual(causa({ registro: reg('Not enough star pairs (3): Image 2 skipped', 'No image was registered to the reference') }), 'estrellas', 'pares');
    igual(causa({ registro: reg('Image 1: no stars found') }), 'estrellas', 'sin estrellas');
    igual(causa({ registro: reg('Memory allocation failed') }), 'memoria', 'reserva');
    igual(causa({ mensaje: 'Aborted(OOM)' }), 'memoria', 'OOM gana a Aborted: es memoria');
    igual(causa({ registro: reg('Images have different size') }), 'tamaños', 'distinto tamaño');
  },

  'el navegador: cuota y motor caído'() {
    igual(causa({ mensaje: "Failed to execute 'write': QuotaExceededError" }), 'disco', 'cuota');
    igual(causa({ mensaje: 'error en el worker del motor: Uncaught RuntimeError: unreachable' }), 'motor', 'worker');
    igual(causa({ mensaje: 'el motor se detuvo (Aborted(Assertion failed))' }), 'motor', 'abort');
  },

  'orden: sin memoria gana a sin estrellas'() {
    igual(causa({ registro: reg('Not enough stars. Image 3 skipped', 'register: not enough memory to do this operation (1 GiB required per thread, 200 MiB considered available)') }), 'memoria', 'memoria primero');
  },

  'escritura fallida: espacio solo en el disco del navegador'() {
    const r = reg('Error writing file r_light_00001.fit');
    igual(causa({ registro: r, almacenamiento: 'opfs' }), 'disco', 'en OPFS');
    igual(causa({ registro: r, almacenamiento: 'memoria' }), null, 'en memoria no se sabe');
    igual(explicarFallo({ registro: r, almacenamiento: 'opfs' }).que.includes('seguramente'), true, 'dice que es probable');
  },

  'lo que no se reconoce: null y sin ayuda'() {
    igual(explicarFallo({ mensaje: 'el comando falló', registro: reg('Unknown command: foo') }), null, 'desconocido');
    igual(explicarFallo(), null, 'sin nada');
    igual(explicarFallo({ registro: [null, { texto: undefined }] }), null, 'registro raro');
    igual(ayudaFallo({ mensaje: 'algo' }), '', 'ayuda vacía');
  },

  'la ayuda junta qué pasó y qué hacer'() {
    const a = ayudaFallo({ registro: reg('No space left!') });
    igual(a.startsWith('No queda espacio en el disco del navegador. Borra'), true, a);
    for (const c of CAUSAS) {
      igual(/[.!]$/.test(c.que) && /[.!]$/.test(c.hacer), true, `${c.causa}: frases terminadas`);
    }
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
