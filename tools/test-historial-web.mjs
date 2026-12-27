// Prueba G6 en Chromium: la pila de deshacer de Siril (parche 0016) con el motor wasm, sobre la
// imagen de referencia de A4. Cinco pasos de edición (fondo, ruido, estirado, saturación y
// curvas), guardando la imagen después de cada uno; luego deshacer y rehacer, y cada imagen
// deshecha tiene que ser la de antes, bit a bit. Las imágenes se suben a CARPETA para que
// tools/test-historial-web.sh las compare, y siril-cli corre el mismo guion (sin los errores
// esperados, que en siril-cli cortan el script).
// G6b: «Deshacer» y «Rehacer» en Editar: cinco cambios (fondo, nitidez, ruido, estirado y
// saturación) y cinco «Deshacer» dan la misma vista previa (el JPEG, bit a bit) y el mismo
// editado.fit (se sube para compararlo), sin rehacer las copias con nitidez y ruido.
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
export const PASOS = ['subsky -auto -scale=5 -simplified -degree=2', 'denoise -mod=0.8', 'asinh -human 50 0', 'satu 0.5 1', 'curves 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1'];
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

  // ── G6b: «Deshacer» y «Rehacer» en Editar, con el motor de la app ──
  console.log('== deshacer en Editar (G6b)');
  const idProyecto = await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { Proyectos } = await import('/app/proyectos.js');
    const al = await AlmacenOpfs.abrir();
    const p = await new Proyectos(al).crear('Referencia A4');
    await al.escribir(`proyectos/${p.id}/resultado.fit`, new Uint8Array(await (await fetch('/datos/ref.fit')).arrayBuffer()));
    return p.id;
  });
  await pagina.goto(`${url}/app/index.html#/editar/${idProyecto}`);
  const listo = async () => {
    await pagina.waitForFunction(() => ['nitidez', 'ruido'].every((k) => ['lista', 'no', 'fallo'].includes(document.getElementById(`editar-paso-${k}`).dataset.estado)) &&
      document.getElementById('editar-previa').dataset.listo === 'si' && document.getElementById('editar-progreso').hidden, null, { timeout: 180_000 });
  };
  // la vista previa en pantalla (su huella) y lo que dicen los botones y los comandos
  const estado = () => pagina.evaluate(async () => {
    const img = document.getElementById('editar-previa');
    const jpg = await (await fetch(img.src)).arrayBuffer();
    const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', jpg))].map((x) => x.toString(16).padStart(2, '0')).join('');
    return { huella, bases: Number(img.dataset.bases), previas: Number(img.dataset.previas),
      deshacer: Number(document.getElementById('editar-deshacer').dataset.pasos), rehacer: Number(document.getElementById('editar-rehacer').dataset.pasos),
      comandos: document.getElementById('editar-comandos').textContent,
      error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText };
  });
  // «Aplicar» y subir editado.fit como web-<nombre>.fit
  let aplicados = 0;
  const aplicar = async (nombre) => {
    const t0 = Date.now();
    await pagina.click('#editar-aplicar');
    aplicados++;
    await pagina.waitForSelector(`#editar-resultado[data-aplicados="${aplicados}"], #editar-error:not([hidden])`, { timeout: 180_000 });
    await listo();
    return pagina.evaluate(async ([id, nombre, t0]) => {
      const { AlmacenOpfs } = await import('/app/almacen.js');
      const al = await AlmacenOpfs.abrir();
      const f = await al.archivo(`proyectos/${id}/editado.fit`);
      const subida = (await fetch(`/subida/web-${nombre}.fit`, { method: 'PUT', body: await f.arrayBuffer() })).ok;
      return { subida, s: (Date.now() - t0) / 1000, error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText };
    }, [idProyecto, nombre, t0]);
  };
  await listo();
  const e0 = await estado();
  const a0 = await aplicar('editar-0');
  ok(!e0.error && a0.subida && !a0.error && e0.deshacer === 0, 'Editar abierto y aplicado sin cambios', a0.error ?? `${a0.s.toFixed(1)} s`);

  // cinco cambios: fondo, nitidez (Wiener), ruido (Suave), estirado (asinh) y saturación
  const CAMBIOS = [
    ['fondo automático', () => pagina.click('#editar-fondo-metodo [data-valor="auto"]')],
    ['nitidez Wiener', () => pagina.click('#editar-nitidez-metodo [data-valor="wiener"]')],
    ['ruido Suave', () => pagina.click('#editar-ruido-metodo [data-valor="suave"]')],
    ['estirado asinh', () => pagina.click('#editar-metodo [data-valor="asinh"]')],
    ['saturación +0,3', () => pagina.fill('#editar-color-saturacion', '650')],
  ];
  const vistos = [e0];
  for (const [que, hacer] of CAMBIOS) {
    await hacer();
    await listo();
    const e = await estado();
    vistos.push(e);
    ok(!e.error && e.deshacer === vistos.length - 1 && e.huella !== vistos.at(-2).huella, `cambio ${vistos.length - 1}: ${que}`, e.error ?? `${e.deshacer} para deshacer`);
  }
  const e5 = vistos[5];
  const a5 = await aplicar('editar-5');
  ok(!a5.error && a5.subida && /wiener/.test(e5.comandos) && /denoise -mod=0.5/.test(e5.comandos), 'aplicado con los cinco cambios', a5.error ?? `${a5.s.toFixed(1)} s; ${e5.comandos.replace(/\n/g, ' · ')}`);

  // cinco «Deshacer» seguidos, sin esperar: vuelve la vista previa de antes, sin rehacer las copias
  for (let i = 0; i < 5; i++) await pagina.click('#editar-deshacer');
  await listo();
  const d5 = await estado();
  ok(d5.huella === e0.huella && d5.comandos === e0.comandos && d5.deshacer === 0 && d5.rehacer === 5,
    'cinco «Deshacer»: la misma vista previa, bit a bit', d5.error ?? `JPEG ${d5.huella.slice(0, 12)}…; ${d5.rehacer} para rehacer`);
  ok(d5.bases === e5.bases, 'deshacer no rehace las copias con nitidez y ruido', `${d5.bases} copias preparadas en total`);
  const ad5 = await aplicar('editar-deshecho');
  ok(!ad5.error && ad5.subida, 'aplicado después de deshacer', ad5.error ?? `${ad5.s.toFixed(1)} s`);

  // cinco «Rehacer»: la vista previa con los cinco cambios otra vez
  for (let i = 0; i < 5; i++) await pagina.click('#editar-rehacer');
  await listo();
  const r5 = await estado();
  ok(r5.huella === e5.huella && r5.comandos === e5.comandos && r5.deshacer === 5 && r5.rehacer === 0 && r5.bases === e5.bases,
    'cinco «Rehacer»: la vista previa editada, bit a bit, sin rehacer copias', r5.error ?? `JPEG ${r5.huella.slice(0, 12)}…`);
  const ar5 = await aplicar('editar-rehecho');
  ok(!ar5.error && ar5.subida, 'aplicado después de rehacer', ar5.error ?? `${ar5.s.toFixed(1)} s`);

  // deshacer 3 (vuelve a «sin ruido»: la copia con Wiener) y un cambio nuevo: ya no hay qué rehacer
  for (let i = 0; i < 3; i++) await pagina.click('#editar-deshacer');
  await listo();
  const d3 = await estado();
  ok(d3.huella === vistos[2].huella && d3.bases === e5.bases, 'deshacer 3: la vista previa del cambio 2', `JPEG ${d3.huella.slice(0, 12)}…`);
  await pagina.click('#editar-metodo [data-valor="ght"]');
  await listo();
  const nuevo = await estado();
  ok(nuevo.deshacer === 3 && nuevo.rehacer === 0 && await pagina.isDisabled('#editar-rehacer'), 'un cambio nuevo borra lo que había para rehacer');
  // al volver a entrar en el proyecto, la pila sigue
  await pagina.goto(`${url}/app/index.html#/proyecto/${idProyecto}`);
  await pagina.goto(`${url}/app/index.html#/editar/${idProyecto}`);
  await listo();
  ok((await estado()).deshacer === 3, 'al volver a Editar se puede seguir deshaciendo');

  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ guion, pasos: PASOS, historia: h?.deshacer ?? [],
    ms: Object.fromEntries(salidas.filter((s) => /^(undo|redo)/.test(s.linea)).map((s) => [s.linea, s.ms])),
    editar: { previas: e5.previas, bases: e5.bases } }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
