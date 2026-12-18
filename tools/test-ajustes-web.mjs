// test-ajustes-web.mjs — los ajustes de procesado (E13) llegan a Siril, con el motor wasm real
// en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-ajustes-web.sh): node tools/test-ajustes-web.mjs URL CARPETA_TOMAS SALIDA
//   1. En «Ajustes» elige menos hilos, 25 % de memoria, resolución mitad, 16 bits y conservar
//      los intermedios; comprueba que se guardan (recarga la página).
//   2. Procesa un proyecto y comprueba que Siril los recibió: su registro (setcpu, setmem,
//      set16bits, la memoria del apilado), lo que el motor dice después (hilos, core.mem_ratio,
//      core.force_16bit), el tamaño del resultado y que process/ sigue en OPFS.
//      Descarga el FITS en SALIDA/reducido.fit para medirlo fuera.
//   3. Contraprueba: «Valores por defecto», procesa otra vez y todo vuelve (todos los hilos,
//      90 %, resolución completa, 32 bits, sin process/). SALIDA/completo.fit.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, carpetaTomas, salida] = process.argv.slice(2);
const tomas = [];
for (const sub of ['lights', 'darks', 'flats', 'biases']) {
  for (const n of fs.readdirSync(path.join(carpetaTomas, sub)).sort()) tomas.push(path.join(carpetaTomas, sub, n));
}

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-ajustes-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });

// dentro de la página se navega cambiando el hash (goto a otra URL recargaría la página y el
// motor arrancaría de nuevo, con todos sus hilos)
const ir = (hash) => pagina.evaluate((h) => { location.hash = h; }, hash);

async function abrirAjustes(recargar = false) {
  if (recargar) await pagina.reload();
  else await pagina.goto(`${url}#/ajustes`);
  // el deslizador de hilos se activa cuando el motor dice cuántos tiene
  await pagina.waitForFunction(() => /\d/.test(document.getElementById('ajustes-hilos-valor').textContent), null, { timeout: 120_000 });
}

/** El motor, desde la página (el mismo módulo que usa la interfaz). */
const enMotor = (f, arg) => pagina.evaluate(async ([cuerpo, a]) => {
  const { motorActual } = await import('/app/motor-compartido.js');
  return new Function('motor', 'a', `return (async () => { ${cuerpo} })()`)(motorActual(), a);
}, [f, arg]);

async function opfsProyecto() {
  return pagina.evaluate(async () => {
    const id = location.hash.split('/').pop();
    let d = await navigator.storage.getDirectory();
    for (const p of ['proyectos', id]) d = await d.getDirectoryHandle(p);
    const r = [];
    for await (const [n, h] of d.entries()) {
      if (h.kind === 'file') r.push(n);
      else { for await (const [m] of h.entries()) r.push(`${n}/${m}`); }
    }
    return r.sort();
  });
}

/** Procesa el proyecto abierto en #/procesar y devuelve el registro de Siril. */
async function procesar(nombre) {
  await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });
  const t0 = Date.now();
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]',
    { state: 'attached', timeout: 600_000 });
  const estado = await pagina.getAttribute('#procesar-estado', 'data-estado');
  const log = await pagina.textContent('#procesar-log');
  if (estado !== 'terminado') {
    console.log(await pagina.textContent('#procesar-error'));
    console.log(log.split('\n').slice(-40).join('\n'));
  }
  comprobar(estado === 'terminado', `${nombre}: procesado en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  fs.writeFileSync(path.join(salida, `${nombre}.log`), log);
  return log;
}

const memoriaApilado = (log) => Number(/Using (\d+) MB memory maximum for stacking/.exec(log)?.[1]);

let rc = 0;
try {
  // ── 1. ajustes ─────────────────────────────────────────────────────────────
  await abrirAjustes();
  const maximos = Number(await pagina.getAttribute('#ajustes-hilos', 'max'));
  const salidaHilos = await pagina.textContent('#ajustes-hilos-valor');
  comprobar(maximos >= 2 && salidaHilos === `todos (${maximos})`, `ajustes: hilos ${salidaHilos}`);
  const hilos = maximos >= 3 ? 2 : 1;
  await pagina.fill('#ajustes-hilos', String(hilos));
  await pagina.fill('#ajustes-memoria', '0.25');
  await pagina.click('#ajustes-escala button[data-valor="0.5"]');
  await pagina.click('#ajustes-bits button[data-valor="16"]');
  await pagina.uncheck('#ajustes-borrar');
  const resumen = `${hilos} ${hilos === 1 ? 'hilo' : 'hilos'} · 25 % de memoria · resolución mitad · 16 bits · se guardan los intermedios`;
  comprobar(await pagina.textContent('#ajustes-resumen') === `Próximo procesado: ${resumen}.`, `ajustes: ${resumen}`);
  await pagina.screenshot({ path: path.join(salida, 'ajustes.png'), fullPage: true });
  // se guardan: siguen después de recargar
  await abrirAjustes(true);
  comprobar(await pagina.textContent('#ajustes-resumen') === `Próximo procesado: ${resumen}.` &&
    await pagina.inputValue('#ajustes-hilos') === String(hilos) && !(await pagina.isChecked('#ajustes-borrar')),
  'ajustes: siguen igual al recargar la página');

  // ── 2. proyecto y procesado con los ajustes ────────────────────────────────
  await pagina.goto(`${url}#/proyectos`);
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', 'Ajustes');
  await pagina.press('#dn-nombre', 'Enter');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await pagina.click('.proyecto a.abrir:has-text("Ajustes")');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await pagina.setInputFiles('#importar', tomas);
  await pagina.waitForFunction((n) => document.querySelectorAll('#revision-lista li').length === n, tomas.length);
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#importar-resultado:not([hidden])', { timeout: 60_000 });
  await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });
  comprobar(await pagina.textContent('#procesar-ajustes') === resumen, `procesar: ajustes a la vista (${resumen})`);
  const script = await pagina.textContent('#procesar-texto-script');
  const preparar = [`setcpu ${hilos}`, 'setmem 0.25', 'set16bits'];
  comprobar(script.includes(preparar.join('\n')) && /seqresample pp_light -scale=0\.5 -interp=area -prefix=res_/.test(script) &&
    !script.includes('-32b'), `script: ${preparar.join(', ')}, seqresample a la mitad y sin -32b`);
  const pasos = await pagina.$$eval('#procesar-pasos li', (l) => l.map((x) => x.dataset.paso));
  comprobar(pasos.includes('reducir'), `procesar: paso «${await pagina.textContent('#procesar-pasos li[data-paso="reducir"] .titulo-paso')}»`);
  await pagina.screenshot({ path: path.join(salida, 'procesar-ajustes.png'), fullPage: true });

  const log1 = await procesar('reducido');
  // lo que dice Siril al recibir cada comando
  comprobar(log1.includes(`Using now ${hilos} logical processor`), `Siril: «Using now ${hilos} logical processor…» (setcpu)`);
  comprobar(log1.includes('Usable memory for stacking changed to 0.25'), 'Siril: «Usable memory for stacking changed to 0.25» (setmem)');
  comprobar(log1.includes('16-bit per channel in processed images mode is active'), 'Siril: «16-bit per channel … is active» (set16bits)');
  comprobar(/res_pp_light_00001\.fit, 3 layer\(s\), 240x160 pixels, 16 bits/.test(log1), 'Siril: luces reducidas a 240×160 y en 16 bits');
  const mem1 = memoriaApilado(log1);
  // Siril de 32 bits (wasm32) no pasa de 1900 MB: con 25 % de unos 4 GB queda por debajo
  comprobar(mem1 > 0 && mem1 < 1900, `Siril: apila con ${mem1} MB como máximo (25 % de la memoria libre del motor)`);
  // y lo que el motor tiene puesto después
  const tras = await enMotor(`
    const m = await motor.memoria();
    const r = await motor.ejecutar('get core.mem_ratio');
    const b = await motor.ejecutar('get core.force_16bit');
    const t = (x) => x.registro.map((e) => e.texto).join(' ');
    return { hilos: m.hilos, ratio: t(r), b16: t(b) };`);
  comprobar(tras.hilos === hilos, `motor: ${tras.hilos} hilos en uso`);
  comprobar(/= 0\.25\b/.test(tras.ratio), `motor: core.mem_ratio → ${tras.ratio.trim()}`);
  comprobar(/true/i.test(tras.b16), `motor: core.force_16bit → ${tras.b16.trim()}`);
  const datos1 = await pagina.textContent('#procesar-datos');
  comprobar(datos1.startsWith('240×160 px'), `resultado: ${datos1}`);
  const opfs1 = await opfsProyecto();
  comprobar(opfs1.some((n) => n.startsWith('process/res_pp_light_')) && opfs1.includes('resultado.fit'),
    `OPFS: process/ se queda (${opfs1.filter((n) => n.startsWith('process/')).length} archivos)`);
  let [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#procesar-bajar')]);
  await descarga.saveAs(path.join(salida, 'reducido.fit'));
  // la tarjeta del motor en Ajustes enseña los hilos en uso
  await ir('#/ajustes');
  // (la tarjeta conserva lo de la visita anterior hasta que el motor contesta)
  await pagina.waitForFunction((t) => document.querySelector('#datos-motor [data-dato="hilos"]').textContent === t,
    `${hilos} de ${maximos}`, { timeout: 10_000 }).catch(() => {});
  const enAjustes = await pagina.textContent('#datos-motor [data-dato="hilos"]');
  comprobar(enAjustes === `${hilos} de ${maximos}`, `ajustes: el motor usa ${enAjustes} hilos`);

  // ── 3. contraprueba: valores por defecto ───────────────────────────────────
  await pagina.click('#ajustes-defecto');
  comprobar(await pagina.textContent('#ajustes-resumen') === `Próximo procesado: ${maximos} hilos · 90 % de memoria · resolución completa · 32 bits.`,
    'contraprueba: valores por defecto');
  await ir('#/proyectos');
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  await pagina.click('.proyecto a.abrir:has-text("Ajustes")');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });
  // la vista se rehace al abrirla (asíncrono): hasta entonces se ve el plan de la vez anterior
  await pagina.waitForFunction((t) => document.getElementById('procesar-ajustes').textContent === t,
    `${maximos} hilos · 90 % de memoria · resolución completa · 32 bits`, { timeout: 10_000 });
  const script2 = await pagina.textContent('#procesar-texto-script');
  comprobar(script2.includes(`setcpu ${maximos}\nsetmem 0.9\nset32bits`) && !script2.includes('seqresample') && script2.includes('-32b'),
    `contraprueba: script con setcpu ${maximos}, setmem 0.9, set32bits, sin seqresample y con -32b`);
  const log2 = await procesar('completo');
  comprobar(log2.includes(`Using now ${maximos} logical processor`) && log2.includes('Usable memory for stacking changed to 0.9') &&
    log2.includes('32-bit per channel in processed images mode is active'), 'contraprueba: Siril vuelve a todos los hilos, 0.9 y 32 bits');
  const mem2 = memoriaApilado(log2);
  // 0,9 frente a 0,25 (con el tope de 1900 MB del Siril de 32 bits)
  comprobar(mem2 > mem1 * 1.5, `contraprueba: apila con ${mem2} MB (con 0,25 eran ${mem1} MB)`);
  const tras2 = await enMotor('return (await motor.memoria()).hilos;');
  comprobar(tras2 === maximos, `contraprueba: el motor vuelve a ${tras2} hilos`);
  const datos2 = await pagina.textContent('#procesar-datos');
  comprobar(datos2.startsWith('480×320 px'), `contraprueba: ${datos2}`);
  const opfs2 = await opfsProyecto();
  comprobar(!opfs2.some((n) => n.startsWith('process/')), 'contraprueba: process/ borrada');
  [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#procesar-bajar')]);
  await descarga.saveAs(path.join(salida, 'completo.fit'));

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
