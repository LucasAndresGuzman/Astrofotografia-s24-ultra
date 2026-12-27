// test-velocidad-web.mjs — la tarjeta «Velocidad» de Ajustes (H5b) con el motor wasm real.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-velocidad-web.sh): node tools/test-velocidad-web.mjs URL SALIDA
//   1. Mide: el motor recibe cada setcpu en su orden, sale una fila por número de hilos y, con
//      más de un núcleo, 1 hilo es claramente más lento que todos (contraprueba de que se mide
//      algo). La recomendación es la de velocidad.js. El motor queda con los hilos que tenía y
//      no queda nada en el disco.
//   2. «Usar…» cambia el ajuste de hilos; al recargar la medida sigue, y va en el informe.
//   3. Cancelar y ocultar la página a mitad: se deja, se dice y todo queda como estaba.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hilosAProbar, vueltas, recomendar } from '../web/app/velocidad.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url, salida] = process.argv.slice(2);

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-velocidad-'));
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES', viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });

const abrir = async () => {
  await pagina.goto(`${url}#/ajustes`);
  await pagina.waitForSelector('#velocidad-medir:not([disabled])', { timeout: 120_000 });
};
/** Anota los comandos que recibe el motor. */
const anotar = () => pagina.evaluate(async () => {
  const { motorActual } = await import(new URL('motor-compartido.js', location.href).href);
  const m = motorActual();
  window.lineas = [];
  if (window.anotando) return;
  window.anotando = true;
  const ejecutar = m.ejecutar.bind(m);
  m.ejecutar = (l) => { window.lineas.push(l); return ejecutar(l); };
});
const estado = () => pagina.evaluate(async () => {
  const { motorActual } = await import(new URL('motor-compartido.js', location.href).href);
  const m = motorActual();
  return { hilos: (await m.memoria()).hilos, archivos: (await m.listar('.')).map((x) => x.nombre), maximos: m.hilosMaximos };
});
const medida = () => pagina.evaluate(() => JSON.parse(localStorage.getItem('siril-velocidad')));
const aviso = () => pagina.textContent('#velocidad-aviso');
const acabar = () => pagina.waitForSelector('#velocidad-medir:not([hidden]):not([disabled])', { timeout: 280_000 });

let rc = 0;
try {
  await abrir();
  const { maximos } = await estado();
  comprobar(maximos >= 2 && await pagina.isHidden('#velocidad-resultado'), `motor con ${maximos} hilos, sin medir todavía`);

  // ── 1. medir ───────────────────────────────────────────────────────────────
  await anotar();
  const t0 = Date.now();
  await pagina.click('#velocidad-medir');
  await pagina.waitForFunction(() => /^Midiendo con /.test(document.getElementById('velocidad-texto').textContent), null, { timeout: 120_000 });
  comprobar(await pagina.isVisible('#velocidad-cancelar') && await pagina.isHidden('#velocidad-resultado'), `midiendo: «${await pagina.textContent('#velocidad-texto')}»`);
  await acabar();
  const m = await medida();
  comprobar(m && await pagina.isHidden('#velocidad-aviso'), `medido en ${((Date.now() - t0) / 1000).toFixed(0)} s${m ? '' : `: ${await aviso()}`}`);
  const lineas = await pagina.evaluate(() => window.lineas);
  const plan = [...vueltas(hilosAProbar(maximos)).map((v) => v.hilos), maximos];   // y al acabar, los que tenía
  comprobar(JSON.stringify(lineas.filter((l) => l.startsWith('setcpu')).map((l) => Number(l.slice(7)))) === JSON.stringify(plan), `setcpu: ${plan.join(' ')}`);
  for (const f of m.filas) console.log(`       ${f.hilos} hilos: ${f.total} ms = alinear ${f.alinear} + apilar ${f.apilar} (pasadas ${f.pasadas.join(', ')})`);
  comprobar(m.tomas === 10 && m.filas.map((f) => f.hilos).join() === hilosAProbar(maximos).join() && m.filas.every((f) => f.alinear > 0 && f.apilar > 0 && f.pasadas.length === 2),
    'una fila por número de hilos, con dos pasadas');
  const menos = m.filas.at(-1), todos = m.filas[0];
  comprobar(menos.total > todos.total * 1.2, `con ${menos.hilos} tarda más que con ${todos.hilos} (×${(menos.total / todos.total).toFixed(2)})`);
  // Por separado: con hilos dentro de otros hilos (parche 0022), alinear con todos tardaba más que
  // con 1 y el total lo tapaba.
  const alinear = (h) => m.filas.find((f) => f.hilos === h).alinear;
  comprobar(alinear(1) > alinear(maximos) * 1.1, `alinear con 1 tarda más que con ${maximos} (×${(alinear(1) / alinear(maximos)).toFixed(2)})`);
  const r = recomendar(m.filas);
  const dice = await pagina.textContent('#velocidad-conclusion');
  comprobar(await pagina.$$eval('#velocidad-filas tr', (l) => l.length) === m.filas.length &&
    (await pagina.textContent('#velocidad-filas tr.mejor th')).startsWith(String(r.hilos)), `recomienda ${r.hilos}: «${dice}»`);
  const e1 = await estado();
  comprobar(e1.hilos === maximos && !e1.archivos.includes('velocidad'), `al acabar: ${e1.hilos} hilos y sin archivos de la prueba`);
  await pagina.locator('#ajustes-velocidad').screenshot({ path: path.join(salida, 'velocidad.png') });

  // ── 2. usar lo recomendado (con una medida fija: la de verdad depende de la máquina) ───────
  const fija = { ...m, filas: hilosAProbar(maximos).map((h) => ({ hilos: h, alinear: 100, apilar: h === 2 ? 1000 : 2000, total: h === 2 ? 1100 : 2100, pasadas: [1, 1] })) };
  await pagina.evaluate((x) => localStorage.setItem('siril-velocidad', JSON.stringify(x)), fija);
  await pagina.reload();
  await pagina.waitForSelector('#velocidad-medir:not([disabled])', { timeout: 120_000 });
  comprobar(await pagina.isVisible('#velocidad-resultado'), 'al recargar, la medida sigue');
  if (maximos > 2) {
    await pagina.click('#velocidad-usar');
    comprobar(await pagina.inputValue('#ajustes-hilos') === '2' && await pagina.evaluate(() => JSON.parse(localStorage.getItem('siril-ajustes')).hilos) === 2 &&
      await pagina.isHidden('#velocidad-usar') && await pagina.isVisible('#velocidad-puesto'), '«Usar 2 hilos» cambia el ajuste de hilos');
  }
  const informe = await pagina.evaluate(async () => {
    const { reunirInforme, textoInforme } = await import(new URL('informe.js', location.href).href);
    const { motorActual } = await import(new URL('motor-compartido.js', location.href).href);
    return textoInforme(await reunirInforme({ motor: motorActual() }));
  });
  comprobar(/^Velocidad: 10 tomas de ejemplo.* · 2 hilos 1\.10 s .*recomendado 2 de \d+$/m.test(informe), 'la medida va en el informe');

  // ── 3. dejarla a mitad ─────────────────────────────────────────────────────
  for (const [como, texto] of [['cancelar', /^Medida cancelada\.$/], ['ocultar', /^La medida se paró al salir de la página/]]) {
    await anotar();
    await pagina.click('#velocidad-medir');
    await pagina.waitForFunction(() => window.lineas.some((l) => l.startsWith('stack')), null, { timeout: 120_000 });
    const tc = Date.now();
    if (como === 'cancelar') await pagina.click('#velocidad-cancelar');
    else await pagina.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    });
    await acabar();
    const e = await estado();
    comprobar(texto.test(await aviso()) && e.hilos === maximos && !e.archivos.includes('velocidad') && JSON.stringify(await medida()) === JSON.stringify(fija),
      `${como} a mitad: «${await aviso()}» en ${((Date.now() - tc) / 1000).toFixed(1)} s; ${e.hilos} hilos, sin archivos y con la medida de antes`);
  }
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
