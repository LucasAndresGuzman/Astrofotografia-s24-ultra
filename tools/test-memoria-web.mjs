// test-memoria-web.mjs — memoria del motor (E14): 60 tomas de 12 MP con el motor wasm real en
// Chromium, sin pasar del límite que sale de la RAM del dispositivo.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-memoria-web.sh): node tools/test-memoria-web.mjs URL CARPETA_TOMAS SALIDA [GB]
//   El navegador dice tener GB de RAM (navigator.deviceMemory, 4 por defecto): el límite
//   automático es la cuarta parte (1024 MB). Comprueba que el motor lo tiene puesto, importa
//   las luces de CARPETA_TOMAS/lights, procesa el proyecto entero (convertir, alinear, apilar)
//   midiendo la memoria del motor cada segundo, y que Siril repartió el trabajo para caber:
//   el montón de wasm (solo crece: su tamaño final es el máximo) no pasa del límite.
//   Contraprueba: el mismo apilado sin límite hace crecer el montón por encima.
//   Deja en SALIDA el registro (procesado.log), las medidas (memoria.json) y el FITS.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, carpetaTomas, salida, gbTexto = '4'] = process.argv.slice(2);
const GB = Number(gbTexto);
const LIMITE = Math.min(3072, Math.max(256, Math.round((GB * 1024) / 4)));   // = limiteAutomatico(GB)
const tomas = fs.readdirSync(path.join(carpetaTomas, 'lights')).sort().map((n) => path.join(carpetaTomas, 'lights', n));
const MB = (b) => Math.round(b / 2 ** 20);

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-memoria-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
// la RAM que dice tener el dispositivo (Chrome la da redondeada en GB)
await ctx.addInitScript((gb) => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => gb }), GB);
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => {
  if (m.type() === 'error') errores.push(m.text());
});

/** El motor, desde la página (el mismo módulo que usa la interfaz). */
const enMotor = (f, arg) => pagina.evaluate(async ([cuerpo, a]) => {
  const { motorActual } = await import('/app/motor-compartido.js');
  return new Function('motor', 'a', `return (async () => { ${cuerpo} })()`)(motorActual(), a);
}, [f, arg]);
const ir = (hash) => pagina.evaluate((h) => { location.hash = h; }, hash);

let rc = 0;
try {
  // ── el límite sale de la RAM del dispositivo ───────────────────────────────
  await pagina.goto(`${url}#/ajustes`);
  await pagina.waitForFunction(() => /\d/.test(document.getElementById('ajustes-hilos-valor').textContent), null, { timeout: 120_000 });
  await pagina.waitForFunction(() => document.querySelector('#datos-motor [data-dato="limite"]').textContent !== '—');
  const enTarjeta = await pagina.textContent('#datos-motor [data-dato="limite"]');
  comprobar(enTarjeta === `${LIMITE} MB (automático: ${GB} GB de RAM)`, `ajustes: límite ${enTarjeta}`);
  const m0 = await enMotor('return motor.memoria();');
  comprobar(MB(m0.limite) === LIMITE && MB(m0.disponible) < LIMITE,
    `motor: límite ${MB(m0.limite)} MB; Siril cree disponibles ${MB(m0.disponible)} MB (montón ${MB(m0.reservada)} MB)`);
  // se conservan los intermedios, para la contraprueba
  await pagina.uncheck('#ajustes-borrar');

  // ── proyecto con las 60 tomas ──────────────────────────────────────────────
  await ir('#/proyectos');
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', '60 tomas');
  await pagina.press('#dn-nombre', 'Enter');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await pagina.click('.proyecto a.abrir:has-text("60 tomas")');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  let t0 = Date.now();
  await pagina.setInputFiles('#importar', tomas);
  await pagina.waitForFunction((n) => document.querySelectorAll('#revision-lista li').length === n, tomas.length, { timeout: 120_000 });
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#importar-resultado:not([hidden])', { timeout: 600_000 });
  comprobar(true, `importar: ${await pagina.textContent('#importar-resultado')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });

  // ── procesar, midiendo la memoria ──────────────────────────────────────────
  t0 = Date.now();
  await pagina.click('#procesar-empezar');
  const medidas = [];
  for (;;) {
    const estado = await pagina.getAttribute('#procesar-estado', 'data-estado');
    if (estado === 'terminado' || estado === 'error' || await pagina.isVisible('#procesar-error')) break;
    const m = await enMotor('return motor.memoria();').catch(() => null);
    const paso = await pagina.$eval('#procesar-pasos li[data-estado="activa"] .titulo-paso', (e) => e.textContent).catch(() => '');
    if (m) medidas.push({ s: (Date.now() - t0) / 1000, paso, reservada: MB(m.reservada), en_uso: MB(m.en_uso), disponible: MB(m.disponible) });
    if (Date.now() - t0 > 1_800_000) throw new Error('FALLO: el procesado pasa de 30 min');
    await new Promise((r) => setTimeout(r, 1000));
  }
  const log = await pagina.textContent('#procesar-log');
  fs.writeFileSync(path.join(salida, 'procesado.log'), log);
  fs.writeFileSync(path.join(salida, 'medidas.json'), JSON.stringify(medidas));
  const estado = await pagina.getAttribute('#procesar-estado', 'data-estado');
  if (estado !== 'terminado') {
    console.log(await pagina.textContent('#procesar-error').catch(() => ''));
    console.log(log.split('\n').slice(-30).join('\n'));
  }
  comprobar(estado === 'terminado', `procesado de ${tomas.length} tomas en ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  const tiempos = await pagina.$$eval('#procesar-pasos li', (l) => l.map((x) => `${x.querySelector('.titulo-paso').textContent} ${x.querySelector('.tiempo').textContent}`));
  console.log(`       pasos: ${tiempos.join(' · ')}`);
  const datos = await pagina.textContent('#procesar-datos');
  comprobar(datos.startsWith(`4000×3000 px · ${tomas.length} de ${tomas.length} luces alineadas`), `resultado: ${datos}`);

  // lo que dijo Siril: trabajó dentro del límite
  const apilado = Number(/Using (\d+) MB memory maximum for stacking/.exec(log)?.[1]);
  const bloques = /We have (\d+) parallel blocks of size (\d+)/.exec(log);
  comprobar(apilado > 0 && apilado < LIMITE && bloques,
    `Siril: apila con ${apilado} MB como máximo, en ${bloques?.[1]} bloques de ${bloques?.[2]} filas`);
  const hilosAlinear = /up to (\d+) thread\(s\) can be used/.exec(log)?.[1];
  console.log(`       alinear: hasta ${hilosAlinear} hilos por la memoria`);

  // y el montón de wasm no pasó del límite (solo crece: el final es el máximo)
  const m1 = await enMotor('return motor.memoria();');
  const pico = Math.max(MB(m1.reservada), ...medidas.map((x) => x.reservada));
  const picoUso = Math.max(...medidas.map((x) => x.en_uso));
  comprobar(pico <= LIMITE, `memoria: el montón de wasm llegó a ${pico} MB (en uso, como mucho ${picoUso} MB): no pasa de ${LIMITE} MB`);

  // ── contraprueba: el mismo apilado sin límite ──────────────────────────────
  const id = await pagina.evaluate(() => location.hash.split('/').pop());
  const sin = await enMotor(`
    await motor.limitarMemoria(0);
    const r = await motor.ejecutar('cd /opfs/proyectos/' + a + '/process');
    const s = await motor.ejecutar('stack r_light rej g 0.3 0.05 -norm=addscale -output_norm -32b -out=../sin_limite');
    const m = await motor.memoria();
    return { cd: r.estado, estado: s.estado, log: s.registro.map((e) => e.texto).join('\\n'), m };`, id);
  fs.writeFileSync(path.join(salida, 'sin-limite.log'), sin.log);
  const apiladoSin = Number(/Using (\d+) MB memory maximum for stacking/.exec(sin.log)?.[1]);
  const bloquesSin = /We have (\d+) parallel blocks of size (\d+)/.exec(sin.log);
  comprobar(sin.estado === 'ok' && apiladoSin > apilado,
    `contraprueba: sin límite apila con ${apiladoSin} MB, en ${bloquesSin?.[1]} bloques de ${bloquesSin?.[2]} filas`);
  comprobar(MB(sin.m.reservada) > LIMITE, `contraprueba: sin límite el montón crece hasta ${MB(sin.m.reservada)} MB (más de ${LIMITE})`);

  // ── el espacio libre del disco también llega a Siril ──────────────────────
  // (el statvfs de Emscripten dice siempre ~1,9 GiB: con 60 tomas de 12 MP la alineación se
  // negaba a escribir 2,7 GiB aunque el disco tuviera de sobra)
  comprobar(!log.includes('Not enough free disk space'), 'disco: Siril no se quejó de espacio con el disco del navegador de verdad');
  // (convert no mira el espacio antes de empezar; las operaciones sobre secuencias sí)
  const disco = await enMotor(`
    await motor.espacioLibre(500);
    await motor.ejecutar('cd /opfs/proyectos/' + a + '/process');
    const r = await motor.ejecutar('seqresample r_light -scale=0.5 -prefix=mitad_');
    await motor.espacioLibre();
    return { estado: r.estado, log: r.registro.map((e) => e.texto).join('\\n') };`, id);
  comprobar(disco.estado !== 'ok' && /Not enough free disk space.*500/.test(disco.log),
    `disco: con 500 MB libres, Siril no reduce a la mitad la secuencia alineada (${/Not enough free disk space[^\n]*/.exec(disco.log)?.[0]})`);

  fs.writeFileSync(path.join(salida, 'memoria.json'), JSON.stringify({ gb: GB, limite: LIMITE, pico, picoUso, apilado, bloques: bloques?.slice(1),
    hilosAlinear, sinLimite: { reservada: MB(sin.m.reservada), apilado: apiladoSin, bloques: bloquesSin?.slice(1) }, pasos: tiempos, medidas }, null, 1));
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#procesar-bajar')]);
  await descarga.saveAs(path.join(salida, 'resultado.fit'));
  comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
} catch (e) {
  console.error(e.message);
  await pagina.screenshot({ path: path.join(salida, 'fallo.png'), fullPage: true }).catch(() => {});
  rc = 1;
} finally {
  await ctx.close();
  fs.rmSync(perfil, { recursive: true, force: true });
}
process.exit(rc);
