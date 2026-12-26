// velocidad.prueba.js — pruebas de la medida de velocidad con varios hilos (H5b), con un motor
// de mentira. El de verdad, en tools/test-velocidad-web.sh. tools/test-proyectos.mjs las corre
// en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { hilosAProbar, vueltas, resumirMedidas, recomendar, medir, guardarMedida, leerMedida, textoMedida } from '../app/velocidad.js';
import { recortarEscena } from '../app/ejemplo.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
const fila = (hilos, total) => ({ hilos, alinear: 0, apilar: total, total, pasadas: [total] });

/** Motor falso: register y stack tardan tiempos[hilos]; anota los comandos. */
function motorFalso(tiempos, { hilos = 8, falla = null } = {}) {
  const m = { carpeta: '/opfs/sesion-x', lineas: [], borrados: [], escritos: [], hilos,
    async memoria() { return { hilos: m.hilos }; },
    async borrar(r) { m.borrados.push(r); },
    async escribir(r) { m.escritos.push(r); },
    async ejecutar(l) {
      m.lineas.push(l);
      if (falla && l.startsWith(falla)) return { estado: 'error', ms: 1, registro: [{ texto: 'mal' }] };
      if (l.startsWith('setcpu ')) m.hilos = Number(l.slice(7));
      return { estado: 'ok', registro: [], ms: l.startsWith('register') ? tiempos[m.hilos] / 4 : l.startsWith('stack') ? (tiempos[m.hilos] * 3) / 4 : 50 };
    } };
  return m;
}
const TIEMPOS = { 8: 4000, 7: 3600, 6: 3000, 4: 3500, 2: 6000 };
const tomas = Array.from({ length: 10 }, (_, i) => ({ name: `light_${i + 1}.fits` }));

const casos = {
  'qué hilos se prueban'() {
    igual([1, 2, 4, 6, 8, 12, 16].map(hilosAProbar), [[1], [2, 1], [4, 3, 2, 1], [6, 5, 4, 3, 2], [8, 7, 6, 4, 2], [12, 9, 6, 3], [16, 12, 8, 4]], 'por máximo');
    igual([null, 0, 2.5].map(hilosAProbar), [[], [], []], 'sin dato');
  },

  'orden: calentamiento, ida y vuelta'() {
    igual(vueltas([8, 6, 4]).map((v) => (v.calentar ? `(${v.hilos})` : String(v.hilos))), ['(8)', '8', '6', '4', '4', '6', '8'], 'vueltas');
    // un freno que crece igual en cada vuelta afecta lo mismo a todos
    const m = vueltas([8, 6, 4]).slice(1).map((v, i) => ({ hilos: v.hilos, alinear: 100, apilar: 1000 + 10 * i }));
    igual(new Set(resumirMedidas(m).map((f) => f.total)).size, 1, 'el calentamiento se reparte');
  },

  'media de las pasadas'() {
    igual(resumirMedidas([{ hilos: 4, alinear: 100, apilar: 300 }, { hilos: 8, alinear: 90, apilar: 200 }, { hilos: 4, alinear: 200, apilar: 400 }]),
      [{ hilos: 8, alinear: 90, apilar: 200, total: 290, pasadas: [290] }, { hilos: 4, alinear: 150, apilar: 350, total: 500, pasadas: [400, 600] }], 'filas');
  },

  'recomendar: el más rápido o, casi iguales, el de menos hilos'() {
    const r = recomendar([fila(8, 4000), fila(6, 3000), fila(4, 3500)]);
    igual([r.hilos, r.maximos, r.todos, r.gana], [6, 8, 4000, 0.25], 'seis');
    igual(recomendar([fila(8, 3000), fila(6, 3100), fila(4, 3400)]).hilos, 6, 'a menos del 5 %, menos hilos');
    igual(recomendar([fila(8, 3000), fila(6, 3200), fila(4, 3400)]).hilos, 8, 'todos');
    igual(recomendar([]), null, 'nada');
  },

  async 'medir: de cero en cada vuelta y todo como estaba al acabar'() {
    const m = motorFalso(TIEMPOS, { hilos: 3 }), pasos = [];
    const filas = await medir(m, { tomas, maximos: 8, alPaso: (p) => pasos.push(p) });
    igual(filas.map((f) => [f.hilos, f.alinear, f.apilar, f.total, f.pasadas.length]),
      [[8, 1000, 3000, 4000, 2], [7, 900, 2700, 3600, 2], [6, 750, 2250, 3000, 2], [4, 875, 2625, 3500, 2], [2, 1500, 4500, 6000, 2]], 'filas');
    igual([pasos.length, pasos[0].calentar, pasos.at(-1).hechas, pasos.at(-1).total], [11, true, 10, 11], 'pasos');
    igual(m.borrados.filter((x) => x === 'velocidad/process').length, 11, 'process/ se borra en cada vuelta');
    igual([m.hilos, m.borrados[0], m.borrados.at(-1), m.escritos.length], [3, 'velocidad', 'velocidad', 10], 'al acabar');
    igual(m.lineas.filter((l) => l.startsWith('register')).length, 11, 'register');
  },

  async 'medir: cancelar y fallar también lo dejan como estaba'() {
    let quedan = 3;
    const m = motorFalso(TIEMPOS);
    const e = await medir(m, { tomas, maximos: 8, alPaso: () => { quedan--; }, seguir: () => quedan > 0 }).catch((x) => x);
    igual([e.codigo, m.hilos, m.lineas.slice(-3), m.borrados.at(-1)], ['cancelado', 8, ['close', 'cd /opfs/sesion-x', 'setcpu 8'], 'velocidad'], 'cancelada');
    const f = motorFalso(TIEMPOS, { falla: 'stack' });
    const x = await medir(f, { tomas, maximos: 8 }).catch((y) => y);
    igual([x.codigo, x.message.startsWith('stack r_light'), x.registro.length, f.borrados.at(-1)], ['comando', true, 1, 'velocidad'], 'fallo');
  },

  'guardar, leer y el texto del informe'() {
    const d = {}, al = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; } };
    igual(leerMedida(8, al), null, 'sin nada');
    const m = { fecha: 'x', tomas: 10, maximos: 8, filas: resumirMedidas([{ hilos: 8, alinear: 1000, apilar: 3000 }, { hilos: 6, alinear: 700, apilar: 2300 }, { hilos: 6, alinear: 800, apilar: 2400 }]) };
    guardarMedida(m, al);
    igual(leerMedida(8, al), m, 'leída');
    igual(leerMedida(4, al), null, 'otro número de hilos');
    igual(textoMedida(m), '10 tomas de ejemplo, alinear + apilar: 8 hilos 4.00 s (1.00 + 3.00; pasadas 4.00) · ' +
      '6 hilos 3.10 s (0.75 + 2.35; pasadas 3.00 y 3.20) · recomendado 6 de 8', 'texto');
    for (const roto of ['{', '{}', '{"filas":[{}],"maximos":8}', '{"filas":[],"maximos":8}']) {
      al.setItem('siril-velocidad', roto);
      igual(leerMedida(8, al), null, roto);
    }
  },

  'recortar la escena de las tomas de ejemplo'() {
    const escena = '12 8 0.04 42\n2\n1 1 1 1 1\n2 2 2 2 2\n1\n5 5\n3\n0 0 0\n1 1 0\n2 2 0\n';
    igual(recortarEscena(escena, 2), '12 8 0.04 42\n2\n1 1 1 1 1\n2 2 2 2 2\n1\n5 5\n2\n0 0 0\n1 1 0\n', 'dos');
    igual(recortarEscena(escena, 9), escena, 'más de las que hay');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
