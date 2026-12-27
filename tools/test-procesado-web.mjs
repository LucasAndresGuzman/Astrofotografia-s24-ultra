// test-procesado-web.mjs — la pantalla de procesado (E8) con el motor wasm real, en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-procesado-web.sh): node tools/test-procesado-web.mjs URL CARPETA_TOMAS SALIDA
//   CARPETA_TOMAS tiene lights/, darks/, flats/ y biases/ (tools/tomas-calibracion.py generar).
//   Crea un proyecto en la página, importa las tomas con el selector, abre «Procesar», lo procesa
//   de principio a fin con Siril dentro de la carpeta del proyecto en OPFS, comprueba los pasos,
//   la vista previa y lo que queda en el disco del navegador, y descarga el FITS en
//   SALIDA/resultado.fit para medirlo fuera. Abre además el resultado en el visor (E9).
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
const cuenta = (sub) => fs.readdirSync(path.join(carpetaTomas, sub)).length;
const N = { lights: cuenta('lights'), darks: cuenta('darks'), flats: cuenta('flats'), biases: cuenta('biases') };

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

// perfil persistente: OPFS en disco, como el Chrome del móvil (ver test-pagina-web.mjs)
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-procesado-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
let rc = 0;
try {
  await pagina.goto(`${url}#/proyectos`);
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });

  // proyecto nuevo e importación por la interfaz
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', 'Calibración sintética');
  await pagina.press('#dn-nombre', 'Enter');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await pagina.click('.proyecto a.abrir:has-text("Calibración sintética")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Calibración sintética');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await pagina.setInputFiles('#importar', tomas);
  await pagina.waitForFunction((n) => document.querySelectorAll('#revision-lista li').length === n, tomas.length);
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#importar-resultado:not([hidden])', { timeout: 60_000 });
  console.log(`  ${await pagina.textContent('#importar-resultado')}`);
  await pagina.waitForFunction((n) => document.querySelector('#proyecto-tipos li')?.textContent === `${n} luz`, N.lights)
    .catch(() => {});
  const recuento = await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent));
  comprobar(JSON.stringify(recuento) === JSON.stringify([`${N.lights} luz`, `${N.darks} oscuras`, `${N.flats} planas`, `${N.biases} bias`]),
    `importar: ${recuento.join(' · ')}`);

  // pantalla de procesado
  await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  const camara = await pagina.getAttribute('#procesar-camara [aria-pressed="true"]', 'data-valor');
  comprobar(camara === 'mono', `procesar: cámara deducida ${camara} ${await pagina.textContent('#procesar-motivo')}`);
  await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });   // el motor arranca
  const t0 = Date.now();
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]',
    { state: 'attached', timeout: 600_000 });
  const estado = await pagina.getAttribute('#procesar-estado', 'data-estado');
  if (estado !== 'terminado') {
    console.log(await pagina.textContent('#procesar-error'));
    console.log((await pagina.textContent('#procesar-log')).split('\n').slice(-40).join('\n'));
  }
  comprobar(estado === 'terminado', `procesar: terminado en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  const estados = await pagina.$$eval('#procesar-pasos li', (l) => l.map((x) => x.dataset.estado));
  comprobar(estados.length === 10 && estados.every((e) => e === 'hecha'), `procesar: los ${estados.length} pasos hechos`);
  const datos = await pagina.textContent('#procesar-datos');
  comprobar(datos.startsWith(`240×160 px · ${N.lights} de ${N.lights} luces alineadas`), `resultado: ${datos}`);
  const vista = await pagina.$eval('#procesar-vista', (i) => ({ w: i.naturalWidth, h: i.naturalHeight, src: i.src }));
  comprobar(vista.w === 240 && vista.h === 160 && vista.src.startsWith('blob:'), `vista previa JPEG ${vista.w}×${vista.h}`);
  await pagina.screenshot({ path: path.join(salida, 'procesar-terminado.png'), fullPage: true });

  // lo que queda en la carpeta del proyecto (OPFS): maestros y resultado, sin la carpeta de trabajo
  const opfs = await pagina.evaluate(async () => {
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
  const raiz = opfs.filter((n) => !n.includes('/'));
  const carpetas = [...new Set(opfs.filter((n) => n.includes('/')).map((n) => n.split('/')[0]))].sort();
  console.log(`  OPFS del proyecto: ${raiz.join(', ')}; carpetas ${carpetas.join(', ')}`);
  comprobar(raiz.includes('resultado.fit') && raiz.includes('vista.jpg') && !carpetas.includes('process') &&
    opfs.filter((n) => n.startsWith('masters/')).length === 3, 'OPFS: resultado.fit, vista.jpg y 3 maestros; sin process/');

  // descarga
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#procesar-bajar')]);
  comprobar(descarga.suggestedFilename() === 'Calibracion sintetica.fit', `descarga: ${descarga.suggestedFilename()}`);
  await descarga.saveAs(path.join(salida, 'resultado.fit'));
  // visor (E9) con el resultado de verdad: tamaño de la cabecera de resultado.fit y doble toque
  await pagina.click('#procesar-ver');
  await pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]', { state: 'attached' });
  const datosVisor = await pagina.textContent('#visor-datos');
  comprobar(datosVisor === '240×160 px · estirado para verlo' && await pagina.getAttribute('#visor-marco', 'data-ajustada') === 'si',
    `visor: ${datosVisor}, ajustada (${await pagina.textContent('#visor-zoom')})`);
  const zoomInicial = await pagina.textContent('#visor-zoom');
  const caja = await pagina.$eval('#visor-marco', (m) => { const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await pagina.touchscreen.tap(caja.x, caja.y);
  await pagina.touchscreen.tap(caja.x, caja.y);
  const zoomAjustada = parseInt(zoomInicial, 10);
  await pagina.waitForFunction(() => document.getElementById('visor-marco').dataset.ajustada === 'no');
  // imagen pequeña: ajustada ya pasa de 100 %, así que el doble toque la pone al doble
  const zoomDoble = parseInt(await pagina.textContent('#visor-zoom'), 10);
  comprobar(Math.abs(zoomDoble - 2 * zoomAjustada) <= 1, `visor: doble toque → ${zoomDoble} % (el doble de ajustada)`);
  // y con el tiempo de verdad (sin reloj fijo), dos toques separados no son doble toque
  await pagina.click('#visor-ajustar');
  await pagina.touchscreen.tap(caja.x, caja.y);
  await new Promise((r) => setTimeout(r, 600));
  await pagina.touchscreen.tap(caja.x, caja.y);
  await new Promise((r) => setTimeout(r, 200));
  comprobar(await pagina.getAttribute('#visor-marco', 'data-ajustada') === 'si', 'visor: dos toques separados (600 ms) no hacen zoom');
  await pagina.screenshot({ path: path.join(salida, 'visor.png') });

  // opciones de apilado (E18a): se vuelve a procesar con otras y se guardan el FITS y el script,
  // que test-procesado-web.sh repite con siril-cli
  const ruta = await pagina.evaluate(() => location.hash.split('/').pop());
  await pagina.goto(`${url}#/procesar/${ruta}`);
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.click('#procesar-apilado summary');
  const APILADOS = [
    ['mejores-recortadas', ['#apilado-usar [data-valor="75"]', '#apilado-bordes [data-valor="recortar"]'],
      (w, h, d) => w < 240 && h < 160 && w > 220 && h > 140 && d.includes(`${N.lights} de ${N.lights} luces alineadas · ${Math.floor(0.75 * (N.lights - 1)) + 1} apiladas`)],
    ['trazas', ['#apilado-restablecer', '#apilado-estrellas [data-valor="trazas"]'], (w, h, d) => w === 240 && h === 160 && !d.includes('alineadas')],
  ];
  for (const [nombre, botones, bien] of APILADOS) {
    for (const b of botones) await pagina.click(b);
    // al cambiar una opción, el resultado de antes ya no se enseña
    await pagina.waitForSelector('#procesar-resultado', { state: 'hidden' });
    fs.writeFileSync(path.join(salida, `${nombre}.ssf`), await pagina.textContent('#procesar-texto-script'));
    await pagina.click('#procesar-empezar');
    await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]', { state: 'attached', timeout: 600_000 });
    if (await pagina.getAttribute('#procesar-estado', 'data-estado') === 'error') throw new Error(`FALLO: ${nombre}: ${await pagina.textContent('#procesar-error')}`);
    const d = await pagina.textContent('#procesar-datos');
    const [, w, h] = /^(\d+)×(\d+) px/.exec(d) ?? [];
    comprobar(bien(Number(w), Number(h), d), `apilado ${await pagina.textContent('#apilado-resumen')}: ${d}`);
    const [bajada] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#procesar-bajar')]);
    await bajada.saveAs(path.join(salida, `${nombre}.fit`));
  }

  // fotos fuera (E18b): se añade una movida y otra sin estrellas (nubes), y Siril las aparta
  await pagina.goto(`${url}#/proyecto/${ruta}`);
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Calibración sintética');
  await pagina.setInputFiles('#importar', ['light_movida.fit', 'light_nubes.fit'].map((n) => path.join(salida, 'malas', n)));
  await pagina.waitForFunction(() => document.querySelectorAll('#revision-lista li').length === 2);
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#importar-resultado:not([hidden])', { timeout: 60_000 });
  await pagina.goto(`${url}#/procesar/${ruta}`);
  await pagina.waitForFunction((n) => document.getElementById('procesar-tomas').textContent.startsWith(`${n} luz`), N.lights + 2);
  await pagina.click('#apilado-restablecer');
  for (const [usar, peores] of [[100, 0], [90, 1]]) {
    await pagina.click(`#apilado-usar [data-valor="${usar}"]`);
    await pagina.waitForSelector('#procesar-resultado', { state: 'hidden' });
    await pagina.click('#procesar-empezar');
    await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]', { state: 'attached', timeout: 600_000 });
    const fuera = await pagina.$$eval('#procesar-fuera-lista li', (l) => l.map((x) => x.textContent));
    comprobar(await pagina.isVisible('#procesar-fuera') && JSON.stringify(fuera) === JSON.stringify(['light_nubes.fit', 'light_movida.fit'].slice(0, 1 + peores)),
      `fuera con el ${usar} %: ${fuera.join(', ')} (${await pagina.textContent('#procesar-datos')})`);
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
