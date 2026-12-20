// Prueba G6 en Chromium: la pila de deshacer de Siril (parche 0016) con el motor wasm, sobre la
// imagen de referencia de A4. Cinco pasos de edición (fondo, ruido, estirado, saturación y
// curvas), guardando la imagen después de cada uno; luego deshacer y rehacer, y cada imagen
// deshecha tiene que ser la de antes, bit a bit. Las imágenes se suben a CARPETA para que
// tools/test-historial-web.sh las compare, y siril-cli corre el mismo guion (sin los errores
// esperados, que en siril-cli cortan el script).
//   node tools/test-historial-web.mjs URL CARPETA      (lo lanza tools/test-historial-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { comandosDeshacer, comandosRehacer, comandosActivar, leerHistorial, leerDeshecho } from '../web/app/historial.js';

const [url, carpeta] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};

// los cinco pasos (los comandos de Editar)
export const PASOS = ['subsky -auto -scale=5', 'denoise -mod=0.8', 'asinh -human 50 0', 'satu 0.5 1', 'curves 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1'];
// el guion: [línea, guardar como, solo en la web (un error esperado)]
const GUION = [
  ['load ref'], ['save h0'],
  // apagado por defecto: no hay nada que deshacer
  ['asinh -human 10 0', null, true], [comandosDeshacer()[0], null, true],
  ['load ref'], [comandosActivar()[0]],
  ...PASOS.map((p, i) => [[p], [`save h${i + 1}`]]).flat(),
  ['history'],
  [comandosDeshacer(5)[0]], ['save d5'],
  ['history'],
  [comandosRehacer(5)[0]], ['save r5'],
  [comandosDeshacer(2)[0]], ['save d2'],
  [comandosRehacer()[0]], ['save r1'],
  // más de los que hay: no hace nada
  [comandosDeshacer(6)[0], null, true], ['save x6'],
  // cargar otra imagen vacía la pila
  ['load ref'], ['history'],
  [comandosActivar(false)[0]],
].map(([linea, , soloWeb]) => ({ linea, soloWeb: Boolean(soloWeb) }));

const navegador = await chromium.launch();
try {
  const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  await pagina.goto(`${url}/datos/`);
  ok(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (hilos del motor)');
  const salidas = await pagina.evaluate(async (guion) => {
    const { MotorSiril } = await import('/motor/siril.js');
    const motor = await MotorSiril.crear();
    await motor.escribir('ref.fit', new Uint8Array(await (await fetch('/datos/ref.fit')).arrayBuffer()));
    await motor.ejecutar('set32bits');
    await motor.ejecutar('setcpu 4');
    const r = [];
    for (const { linea } of guion) {
      const t0 = performance.now();
      const x = await motor.ejecutar(linea);
      r.push({ linea, estado: x.estado, registro: (x.registro ?? []).map((e) => e.texto ?? e), ms: Math.round(performance.now() - t0) });
      const m = /^save (\w+)$/.exec(linea);
      if (m && x.estado === 'ok') {
        const bytes = await motor.leer(`${m[1]}.fit`);
        await fetch(`/subida/web-${m[1]}.fit`, { method: 'PUT', body: bytes });
      }
    }
    await motor.cerrar();
    return r;
  }, GUION);

  const de = (linea, n = 0) => salidas.filter((s) => s.linea === linea)[n];
  const mal = salidas.filter((s, i) => s.estado !== 'ok' && !GUION[i].soloWeb);
  ok(!mal.length, 'el guion corre entero', mal.map((s) => `${s.linea}: ${s.registro.slice(-2).join(' / ')}`).join(' | '));

  // apagado por defecto
  const apagado = salidas[3];
  ok(apagado.estado !== 'ok' && leerDeshecho(apagado.registro).error === 'Cannot undo 1 step(s): only 0 in the history.',
    'sin «history on», no hay nada que deshacer', leerDeshecho(apagado.registro).error);

  // los cinco pasos, en el historial
  const h = leerHistorial(de('history', 0).registro);
  ok(h?.activo && h.deshacer.length === 5 && h.rehacer.length === 0 && h.completo && h.deshacer.every(Boolean),
    'cinco pasos en el historial, cada uno con su descripción', h?.deshacer.join(' · '));
  const deshecho = leerDeshecho(de('undo 5').registro);
  ok(deshecho.deshechos?.length === 5 && deshecho.deshechos[0] === h.deshacer[4], 'deshacer 5 pasos, del último al primero',
    `${de('undo 5').ms} ms: ${deshecho.deshechos?.join(' · ')}`);
  const h2 = leerHistorial(de('history', 1).registro);
  ok(h2?.deshacer.length === 0 && h2.rehacer.length === 5 && h2.rehacer[0] === h.deshacer[0], 'después: nada que deshacer y cinco para rehacer');
  ok(leerDeshecho(de('redo 5').registro).rehechos?.length === 5, 'rehacer 5 pasos', `${de('redo 5').ms} ms`);
  const demasiados = de('undo 6');
  ok(demasiados.estado !== 'ok' && leerDeshecho(demasiados.registro).error === 'Cannot undo 6 step(s): only 4 in the history.',
    'deshacer más pasos de los que hay: error y no toca nada', leerDeshecho(demasiados.registro).error);
  const h3 = leerHistorial(de('history', 2).registro);
  ok(h3?.activo && h3.deshacer.length === 0 && h3.rehacer.length === 0, 'cargar otra imagen vacía el historial');

  const guion = GUION.filter((g) => !g.soloWeb).map((g) => g.linea);
  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ guion, pasos: PASOS, historia: h?.deshacer ?? [],
    ms: Object.fromEntries(salidas.filter((s) => /^(undo|redo)/.test(s.linea)).map((s) => [s.linea, s.ms])) }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
