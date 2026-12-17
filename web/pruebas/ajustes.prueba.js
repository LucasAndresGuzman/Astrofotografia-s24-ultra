// ajustes.prueba.js — pruebas de los ajustes de procesado (E13): lo guardado se valida, se
// recorta a los hilos del motor y se convierte en opciones del script de Siril.
// tools/test-proyectos.mjs las corre en Node y en Chromium. Que los valores llegan a Siril
// (setcpu, setmem…) lo prueba tools/test-ajustes-web.sh con el motor real.
// ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { AJUSTES_DEFECTO, normalizarAjustes, leerAjustes, guardarAjustes, opcionesScript, resumirAjustes,
  hilosEfectivos, limiteAutomatico, limiteEfectivo, describirLimite } from '../app/ajustes.js';
import { generarScript } from '../app/script-siril.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
/** localStorage de mentira */
function almacen(inicial = {}) {
  const d = { ...inicial };
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, datos: d };
}

const casos = {
  'por defecto y lo guardado roto'() {
    igual(leerAjustes(almacen()), AJUSTES_DEFECTO, 'sin nada');
    igual(leerAjustes(almacen({ 'siril-ajustes': '{roto' })), AJUSTES_DEFECTO, 'JSON roto');
    igual(normalizarAjustes({ hilos: 0, memoria: 'x', escala: 0.3, bits: 8, borrarIntermedios: 'no' }), AJUSTES_DEFECTO, 'valores raros');
    igual(normalizarAjustes({ hilos: 4.5 }).hilos, null, 'hilos no enteros');
    igual(normalizarAjustes(null), AJUSTES_DEFECTO, 'null');
  },

  'memoria: dentro de 10–90 % y en pasos de 5'() {
    igual(normalizarAjustes({ memoria: 0.02 }).memoria, 0.1, 'mínimo');
    igual(normalizarAjustes({ memoria: 3 }).memoria, 0.9, 'máximo');
    igual(normalizarAjustes({ memoria: 0.62 }).memoria, 0.6, 'redondeo');
    igual(normalizarAjustes({ memoria: 0.35 }).memoria, 0.35, 'paso exacto');
  },

  'guardar y volver a leer'() {
    const a = almacen();
    const g = guardarAjustes({ hilos: 3, memoria: 0.5, escala: 0.25, bits: 16, borrarIntermedios: false, otro: 1 }, a);
    igual(g, { hilos: 3, memoria: 0.5, escala: 0.25, bits: 16, borrarIntermedios: false, limite: null }, 'guardado (sin claves desconocidas)');
    igual(leerAjustes(a), g, 'leído');
  },

  'hilos: todos o los elegidos, sin pasar de los del motor'() {
    const d = normalizarAjustes({});
    igual(hilosEfectivos(d, 8), 8, 'todos');
    igual(hilosEfectivos(d, null), null, 'motor sin datos');
    igual(hilosEfectivos(normalizarAjustes({ hilos: 3 }), 8), 3, 'elegidos');
    igual(hilosEfectivos(normalizarAjustes({ hilos: 12 }), 8), 8, 'más que el motor');
  },

  'opciones del script: los valores llegan al paso Preparar'() {
    const o = opcionesScript(normalizarAjustes({}), 8);
    igual(o, { hilos: 8, memoria: 0.9, modoBits: 32, bits32: true, escala: 1 }, 'por defecto');
    const r = generarScript({ tomas: { lights: 5 }, carpeta: '/opfs/proyectos/p', ...o });
    igual(r.pasos[0].comandos, ['setcpu 8', 'setmem 0.9', 'set32bits', 'cd /opfs/proyectos/p'], 'preparar por defecto');
    const s = generarScript({ tomas: { lights: 5 }, ...opcionesScript(normalizarAjustes({ hilos: 2, memoria: 0.25, escala: 0.5, bits: 16 }), 8) });
    igual(s.pasos[0].comandos, ['setcpu 2', 'setmem 0.25', 'set16bits'], 'preparar elegido');
    igual(s.comandos.some((c) => c.startsWith('seqresample light -scale=0.5')), true, 'reduce');
    igual(s.comandos.some((c) => c.includes('-32b')), false, 'sin -32b');
    igual(opcionesScript(normalizarAjustes({}), null).hilos, null, 'sin hilos del motor no hay setcpu');
  },

  'límite de memoria del motor (E14): un cuarto de la RAM o el elegido'() {
    igual([0.25, 1, 2, 4, 8, 16].map(limiteAutomatico), [256, 256, 512, 1024, 2048, 3072], 'automático según la RAM');
    igual([undefined, null, 0, NaN].map(limiteAutomatico), [1024, 1024, 1024, 1024], 'sin el dato de la RAM');
    igual(limiteEfectivo(normalizarAjustes({}), 8), { mb: 2048, automatico: true, gb: 8 }, 'automático con 8 GB');
    igual(limiteEfectivo(normalizarAjustes({ limite: 1024 }), 8), { mb: 1024, automatico: false, gb: 8 }, 'elegido');
    igual(normalizarAjustes({ limite: 1500 }).limite, null, 'valor que no se ofrece');
    igual([describirLimite(limiteEfectivo(normalizarAjustes({}), 8)), describirLimite(limiteEfectivo(normalizarAjustes({}), null)),
      describirLimite(limiteEfectivo(normalizarAjustes({ limite: 3072 }), 4))],
    ['2048 MB (automático: 8 GB de RAM)', '1024 MB (automático: el navegador no dice la RAM)', '3072 MB (elegido)'], 'descripción');
  },

  'resumen'() {
    igual(resumirAjustes(normalizarAjustes({}), 8), '8 hilos · 90 % de memoria · resolución completa · 32 bits', 'por defecto');
    igual(resumirAjustes(normalizarAjustes({ hilos: 1, memoria: 0.5, escala: 0.5, bits: 16, borrarIntermedios: false }), 8),
      '1 hilo · 50 % de memoria · resolución mitad · 16 bits · se guardan los intermedios', 'elegidos');
    igual(resumirAjustes(normalizarAjustes({}), null).startsWith('todos los hilos'), true, 'sin motor');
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
