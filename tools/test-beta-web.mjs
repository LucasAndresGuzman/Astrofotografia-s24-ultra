// test-beta-web.mjs — prueba integral de la beta (E16): el recorrido entero de una persona con
// fotos de móvil, en el sitio tal como se publica y con el motor wasm real, en vista móvil.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-beta-web.sh): node tools/test-beta-web.mjs URL CARPETA_TOMAS SALIDA
//   CARPETA_TOMAS: la de tools/tomas-movil.py (jpeg/, dng/ y dng/oscuras/).
//   Por cada proyecto (JPEG del móvil; DNG con oscuras): crearlo, importar, revisar el tipo
//   propuesto, procesar con la cámara que deduce la página, ver el resultado, editarlo y
//   aplicar, exportar y descargar. Capturas de cada paso en SALIDA/<proyecto>/.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, carpetaTomas, salida] = process.argv.slice(2);
const listar = (d) => fs.readdirSync(d).filter((n) => fs.statSync(path.join(d, n)).isFile()).sort().map((n) => path.join(d, n));

const PROYECTOS = [
  { nombre: 'Galaxy JPEG', dir: 'jpeg', archivos: listar(path.join(carpetaTomas, 'jpeg')),
    recuento: (n) => [`${n} luz`, '0 oscuras', '0 planas', '0 bias'], camara: 'rgb', formato: 'jpg', miniaturas: 'lista' },
  { nombre: 'Galaxy DNG', dir: 'dng', archivos: [...listar(path.join(carpetaTomas, 'dng')), ...listar(path.join(carpetaTomas, 'dng', 'oscuras'))],
    // los DNG sintéticos no llevan vista previa dentro (los del móvil sí): miniatura «sin vista»
    recuento: (n) => [`${n - 3} luz`, '3 oscuras', '0 planas', '0 bias'], camara: 'color', formato: 'png', miniaturas: 'sin-vista' },
];

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}
const segundos = (t0) => `${((Date.now() - t0) / 1000).toFixed(0)} s`;

// perfil persistente: OPFS en disco, como el Chrome del móvil (ver test-pagina-web.mjs)
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-beta-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
let rc = 0, dir = salida;
const captura = (n) => pagina.screenshot({ path: path.join(dir, `${n}.png`), fullPage: true });
const informe = {};

try {
  const t0 = Date.now();
  await pagina.goto(url);
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]', { timeout: 120_000 });
  comprobar(await pagina.evaluate(() => crossOriginIsolated), `sitio aislado y motor listo en ${segundos(t0)} (${await pagina.textContent('#version')})`);

  for (const p of PROYECTOS) {
    console.log(`== ${p.nombre}: ${p.archivos.length} archivos`);
    dir = path.join(salida, p.dir);
    fs.mkdirSync(dir, { recursive: true });
    const r = informe[p.nombre] = {};

    // 1. proyecto nuevo
    await pagina.goto(`${url}#/proyectos`);
    await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
    await pagina.click('#nuevo-proyecto');
    await pagina.fill('#dn-nombre', p.nombre);
    await pagina.press('#dn-nombre', 'Enter');
    await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
    await pagina.click(`.proyecto a.abrir:has-text("${p.nombre}")`);
    await pagina.waitForFunction((n) => document.getElementById('proyecto-nombre').textContent === n, p.nombre);
    await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });

    // 2. importar: revisión con el tipo propuesto y copia
    await pagina.setInputFiles('#importar', p.archivos);
    await pagina.waitForFunction((n) => document.querySelectorAll('#revision-lista li').length === n, p.archivos.length, { timeout: 60_000 });
    const propuestos = await pagina.$$eval('#revision-lista li', (l) => l.map((x) => x.dataset.tipo));
    const motivos = [...new Set(await pagina.$$eval('#revision-lista .motivo', (l) => l.map((x) => x.textContent)))];
    console.log(`  revisión: ${await pagina.textContent('#revision-resumen')} (${motivos.join('; ')})`);
    await captura('1-revision');
    const t1 = Date.now();
    await pagina.click('#importar-ya');
    await pagina.waitForSelector('#importar-resultado:not([hidden])', { timeout: 300_000 });
    r.importar = segundos(t1);
    await pagina.waitForFunction((n) => document.querySelector('#proyecto-tipos li')?.textContent !== '0 luz', null).catch(() => {});
    const recuento = await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent));
    comprobar(JSON.stringify(recuento) === JSON.stringify(p.recuento(p.archivos.length)),
      `importar en ${r.importar}: ${await pagina.textContent('#importar-resultado')} → ${recuento.join(' · ')} (propuestos: ${propuestos.join(',')})`);
    await pagina.waitForFunction(() => !document.querySelector('#grupos-tomas .miniatura[data-estado="pendiente"]'), null, { timeout: 120_000 })
      .catch(() => {});
    const miniaturas = await pagina.$$eval('#grupos-tomas .miniatura', (l) => l.map((x) => x.dataset.estado));
    comprobar(miniaturas.slice(0, 3).every((e) => e === p.miniaturas),
      `miniaturas: ${miniaturas.filter((e) => e === 'lista').length} de ${miniaturas.length} dibujadas (${[...new Set(miniaturas)].join(', ')})`);
    await captura('2-proyecto');

    // 3. procesar con la cámara que deduce la página
    await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
    await pagina.click('#ir-procesar');
    await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
    comprobar(await pagina.textContent('#procesar-nombre') === p.nombre, `procesar: abre «${p.nombre}»`);
    await pagina.waitForFunction(() => document.querySelector('#procesar-camara [aria-pressed="true"]'));
    const camara = await pagina.getAttribute('#procesar-camara [aria-pressed="true"]', 'data-valor');
    comprobar(camara === p.camara, `procesar: cámara deducida «${camara}» ${await pagina.textContent('#procesar-motivo')}`);
    const pasos = await pagina.$$eval('#procesar-pasos .titulo-paso', (l) => l.map((x) => x.textContent));
    console.log(`  plan: ${pasos.join(' → ')}`);
    await pagina.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });
    const t2 = Date.now();
    await pagina.click('#procesar-empezar');
    await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]',
      { state: 'attached', timeout: 1_800_000 });
    r.procesar = segundos(t2);
    const estado = await pagina.getAttribute('#procesar-estado', 'data-estado');
    if (estado !== 'terminado') {
      console.log(await pagina.textContent('#procesar-error'));
      console.log((await pagina.textContent('#procesar-log')).split('\n').slice(-40).join('\n'));
    }
    const datos = await pagina.textContent('#procesar-datos');
    comprobar(estado === 'terminado', `procesar: terminado en ${r.procesar}: ${datos}`);
    const n = p.recuento(p.archivos.length)[0].split(' ')[0];
    comprobar(datos.includes(`${n} de ${n} luces alineadas`), 'procesar: todas las luces alineadas');
    r.datos = datos;
    await captura('3-procesado');

    // 4. visor
    await pagina.click('#procesar-ver');
    await pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]', { state: 'attached' });
    comprobar(true, `visor: ${await pagina.textContent('#visor-datos')}`);
    await captura('4-visor');

    // 5. editar: los valores por defecto (estirado automático) y aplicar
    await pagina.click('#visor-editar');
    await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"]', { state: 'attached' });
    const t3 = Date.now();
    await pagina.waitForFunction(() => document.getElementById('editar-previa').dataset.listo === 'si' ||
      !document.getElementById('editar-error').hidden, null, { timeout: 300_000 });
    comprobar(await pagina.isHidden('#editar-error'), `editar: vista previa en ${segundos(t3)} (${await pagina.textContent('#editar-estado')})`);
    await captura('5-editar');
    // el contador sigue de un proyecto a otro: hay que esperar a que suba desde el actual
    const aplicados = Number(await pagina.getAttribute('#editar-resultado', 'data-aplicados'));
    const t4 = Date.now();
    await pagina.click('#editar-aplicar');
    await pagina.waitForFunction((k) => Number(document.getElementById('editar-resultado').dataset.aplicados) > k ||
      !document.getElementById('editar-error').hidden, aplicados, { timeout: 600_000 });
    const aplicado = await pagina.textContent('#editar-resultado');
    comprobar(await pagina.isHidden('#editar-error') && aplicado.startsWith('Aplicado al resultado'), `editar: aplicado en ${segundos(t4)}: ${aplicado}`);

    // 6. exportar y descargar
    await pagina.click('#editar-exportar');
    await pagina.waitForSelector('.vista[data-vista="exportar"]:not([hidden]) #exportar-cuerpo[data-listo="si"]', { state: 'attached' });
    await pagina.click(`#exportar-formato [data-valor="${p.formato}"]`);
    const t5 = Date.now();
    await pagina.click('#exportar-preparar');
    await pagina.waitForSelector('#exportar-listo:not([hidden]), #exportar-error:not([hidden])', { timeout: 600_000 });
    comprobar(await pagina.isHidden('#exportar-error') && (await pagina.textContent('#exportar-origen')).startsWith('La imagen editada'),
      `exportar: ${await pagina.textContent('#exportar-listo-nombre')} (${await pagina.textContent('#exportar-listo-datos')}) en ${segundos(t5)}`);
    await captura('6-exportar');
    const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#exportar-bajar')]);
    await descarga.saveAs(path.join(dir, `exportado.${p.formato}`));
    comprobar(fs.statSync(path.join(dir, `exportado.${p.formato}`)).size > 10_000, `descarga: ${descarga.suggestedFilename()}`);
  }

  // copia de seguridad (E18d): guardar el DNG, borrarlo, abrir la copia y seguir donde estaba
  console.log('== Copia de seguridad');
  dir = salida;
  const huella = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  await pagina.goto(`${url}#/proyectos`);
  await pagina.click('.proyecto a.abrir:has-text("Galaxy DNG")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Galaxy DNG');
  await pagina.click('#guardar-copia');
  await pagina.waitForSelector('#dc-aceptar:not([hidden])');
  const t8 = Date.now();
  const [bajada] = await Promise.all([pagina.waitForEvent('download', { timeout: 120_000 }), pagina.click('#dc-aceptar')]);
  const zip = path.join(salida, 'copia.zip');
  await bajada.saveAs(zip);
  comprobar(fs.statSync(zip).size > 30e6, `guardar: ${bajada.suggestedFilename()}, ${(fs.statSync(zip).size / 1e6).toFixed(0)} MB en ${segundos(t8)}`);
  await pagina.click('#dc-cerrar');
  await pagina.click('.volver');
  await pagina.click('.proyecto:has-text("Galaxy DNG") [data-accion="borrar"]');
  await pagina.click('#db-aceptar');
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 1);
  await pagina.reload();   // como otro día: el motor arranca sin saber nada del proyecto
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]', { timeout: 120_000 });
  const t9 = Date.now();
  await pagina.setInputFiles('#archivo-copia', zip);
  await pagina.waitForSelector('#dc-aceptar:not([hidden])');
  await pagina.click('#dc-aceptar');
  await pagina.waitForSelector('#copia-resultado:not([hidden])', { timeout: 120_000 });
  comprobar((await pagina.textContent('.proyecto:has-text("Galaxy DNG") .recuento')) === '6 luz · 3 oscuras', `abrir, con el original borrado: en ${segundos(t9)}, con sus fotos`);
  await pagina.click('.proyecto a.abrir:has-text("Galaxy DNG")');
  await pagina.waitForSelector('#ir-exportar:not([hidden])');
  const nuevo = await pagina.evaluate(() => location.hash.split('/').pop());
  await pagina.goto(`${url}#/exportar/${nuevo}`);
  await pagina.waitForSelector('.vista[data-vista="exportar"]:not([hidden]) #exportar-cuerpo[data-listo="si"]', { state: 'attached' });
  await pagina.click('#exportar-formato [data-valor="png"]');
  await pagina.click('#exportar-preparar');
  await pagina.waitForSelector('#exportar-listo:not([hidden]), #exportar-error:not([hidden])', { timeout: 300_000 });
  const [otra] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#exportar-bajar')]);
  await otra.saveAs(path.join(salida, 'tras-copia.png'));
  comprobar(huella(path.join(salida, 'tras-copia.png')) === huella(path.join(salida, 'dng', 'exportado.png')), 'exportar el proyecto restaurado da el mismo PNG, byte a byte');
  await pagina.goto(`${url}#/procesar/${nuevo}`);
  await pagina.waitForSelector('#procesar-empezar:not([disabled])');
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]', { state: 'attached', timeout: 600_000 });
  comprobar((await pagina.textContent('#procesar-datos')).includes('6 de 6 luces alineadas'), 'procesar otra vez el proyecto restaurado');

  // los dos proyectos en la lista, con su recuento
  await pagina.goto(`${url}#/proyectos`);
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  dir = salida;
  await captura('7-proyectos');

  // catálogos de estrellas (G1b): los de verdad (39 MB), a través del service worker de Pages
  console.log('== Catálogos de estrellas');
  await pagina.goto(`${url}#/ajustes`);
  const estadoCat = () => pagina.waitForFunction(() => !document.getElementById('ajustes-catalogos').dataset.mirando &&
    /^(Sin descargar|Descargados)/.test(document.getElementById('catalogos-estado').textContent));
  await estadoCat();
  comprobar((await pagina.textContent('#catalogos-estado')) ===
    'Sin descargar. Ocupan 78,6 MB en el navegador; la descarga es de 39,4 MB.', await pagina.textContent('#catalogos-estado'));
  const t6 = Date.now();
  await pagina.click('#catalogos-descargar');
  await pagina.waitForFunction(() => /^Descargados/.test(document.getElementById('catalogos-estado').textContent) ||
    !document.getElementById('catalogos-error').hidden, null, { timeout: 300_000 });
  comprobar(await pagina.isHidden('#catalogos-error'), `${await pagina.textContent('#catalogos-estado')} (${segundos(t6)})`);
  await captura('8-catalogos');
  const t7 = Date.now();
  await pagina.click('#catalogos-comprobar');
  await pagina.waitForFunction(() => /^Comprobados|Sin descargar/.test(document.getElementById('catalogos-estado').textContent), null, { timeout: 300_000 });
  comprobar((await pagina.textContent('#catalogos-estado')) === 'Comprobados: están bien.', `comprobados de nuevo (${segundos(t7)})`);
  console.log(`  disco del navegador: ${await pagina.evaluate(async () => { const e = await navigator.storage.estimate(); return `${(e.usage / 1e6).toFixed(0)} MB usados`; })}`);
  comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
  fs.writeFileSync(path.join(salida, 'informe.json'), JSON.stringify(informe, null, 1));
} catch (e) {
  console.error(e.message);
  if (errores.length) console.error(`  errores de la página: ${errores.join(' | ')}`);
  await captura('fallo').catch(() => {});
  rc = 1;
} finally {
  await ctx.close();
  fs.rmSync(perfil, { recursive: true, force: true });
}
process.exit(rc);
