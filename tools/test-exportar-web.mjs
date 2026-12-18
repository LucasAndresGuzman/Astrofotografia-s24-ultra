// test-exportar-web.mjs — la pantalla de exportar (E12) con el motor wasm real, en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-exportar-web.sh): node tools/test-exportar-web.mjs URL SALIDA
//   En URL/prueba/ están resultado.fit (lineal) y editado.fit (estirado por siril-cli). Crea un
//   proyecto con los dos, abre «Exportar» y para cada caso toca los botones como lo haría
//   alguien, comprueba los comandos y el nombre, prepara el archivo y lo descarga en
//   SALIDA/<caso>.<ext>. Los JPG y PNG los abre además Chromium (createImageBitmap). Escribe
//   SALIDA/casos.json para que el .sh los abra con otros programas y los compare con el origen.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, salida] = process.argv.slice(2);

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

// Cada caso parte de lo que dejó el anterior, como en la pantalla. toques: [opción, valor] son
// botones (data-opcion/data-valor); ['calidad', n] y ['comprimir', b] los otros controles.
// Para la comparación: origen (editado o resultado), maxdim, estirar y bits esperados.
const CASOS = {
  jpg: { toques: [], comandos: ['load editado', 'savejpg exportar 95'], nombre: 'Exportacion de prueba.jpg', medidas: '2400×1600 px',
    origen: 'editado', bits: 8 },
  png: { toques: [['formato', 'png']], comandos: ['load editado', 'savepng exportar'], nombre: 'Exportacion de prueba.png', origen: 'editado', bits: 16 },
  'tif-16': { toques: [['formato', 'tif']], comandos: ['load editado', 'savetif exportar -deflate'], nombre: 'Exportacion de prueba.tif',
    origen: 'editado', bits: 16 },
  'tif-8': { toques: [['bits', '8'], ['comprimir', false]], comandos: ['load editado', 'savetif8 exportar'], nombre: 'Exportacion de prueba.tif',
    origen: 'editado', bits: 8 },
  'tif-32': { toques: [['bits', '32'], ['comprimir', true]], comandos: ['load editado', 'savetif32 exportar -deflate'],
    nombre: 'Exportacion de prueba.tif', origen: 'editado', bits: 32 },
  fit: { toques: [['formato', 'fit']], comandos: ['load editado', 'save exportar'], nombre: 'Exportacion de prueba.fit', origen: 'editado', bits: 32 },
  'jpg-2048': { toques: [['formato', 'jpg'], ['calidad', 90], ['tamano', '2048']], comandos: ['load editado', 'resample -maxdim=2048', 'savejpg exportar 90'],
    nombre: 'Exportacion de prueba 2048 px.jpg', medidas: '2048×1365 px', origen: 'editado', maxdim: 2048, bits: 8 },
  'lineal-png': { toques: [['tamano', 'original'], ['origen', 'lineal'], ['formato', 'png']],
    comandos: ['load resultado', 'autostretch -linked', 'savepng exportar'], nombre: 'Exportacion de prueba lineal.png',
    origen: 'resultado', estirar: true, bits: 16 },
  'lineal-fit': { toques: [['formato', 'fit']], comandos: ['load resultado', 'save exportar'], nombre: 'Exportacion de prueba lineal.fit',
    origen: 'resultado', bits: 32 },
};

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-exportar-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
const preparados = () => pagina.$eval('#exportar-listo', (e) => Number(e.dataset.preparados));
let rc = 0;
try {
  await pagina.goto(`${url}app/#/proyectos`);
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  const id = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const a = await AlmacenOpfs.abrir();
    const p = await new Proyectos(a).crear('Exportación de prueba');
    for (const n of ['resultado.fit', 'editado.fit'])
      await a.escribir(`proyectos/${p.id}/${n}`, await (await fetch(`../prueba/${n}`)).blob());
    return p.id;
  });
  await pagina.evaluate((i) => { location.hash = `#/exportar/${i}`; }, id);
  await pagina.waitForSelector('.vista[data-vista="exportar"]:not([hidden]) #exportar-cuerpo[data-listo="si"]', { state: 'attached' });
  await pagina.waitForFunction(() => !document.getElementById('exportar-preparar').disabled, null, { timeout: 120_000 });
  comprobar(await pagina.getAttribute('#exportar-formato [aria-pressed="true"]', 'data-valor') === 'jpg' &&
    await pagina.getAttribute('#exportar-origen-grupo [aria-pressed="true"]', 'data-valor') === 'editado' &&
    await pagina.isDisabled('#exportar-tamano [data-valor="4096"]') && !(await pagina.isDisabled('#exportar-tamano [data-valor="2048"]')),
  'exportar: por defecto JPG de la imagen editada; 4096 px no reduce una de 2400');

  const casos = {};
  for (const [nombre, caso] of Object.entries(CASOS)) {
    for (const [k, v] of caso.toques) {
      if (k === 'calidad') await pagina.fill('#exportar-calidad', String(v));
      else if (k === 'comprimir') await pagina.setChecked('#exportar-comprimir', v);
      else await pagina.click(`[data-vista="exportar"] button[data-opcion="${k}"][data-valor="${v}"]`);
    }
    const comandos = (await pagina.textContent('#exportar-comandos')).split('\n');
    comprobar(JSON.stringify(comandos) === JSON.stringify(caso.comandos), `${nombre}: comandos «${comandos.join(' ; ')}»`);
    const n = await preparados();
    await pagina.click('#exportar-preparar');
    await pagina.waitForFunction((k) => Number(document.getElementById('exportar-listo').dataset.preparados) > k ||
      !document.getElementById('exportar-error').hidden, n, { timeout: 180_000 });
    if (await pagina.isVisible('#exportar-error'))
      throw new Error(`${nombre}: ${await pagina.textContent('#exportar-error-titulo')} ${await pagina.textContent('#exportar-error-detalle')}`);
    const [nom, datos] = [await pagina.textContent('#exportar-listo-nombre'), await pagina.textContent('#exportar-listo-datos')];
    comprobar(nom === caso.nombre && (!caso.medidas || datos.startsWith(caso.medidas)), `${nombre}: listo «${nom}» (${datos})`);
    const ext = path.extname(caso.nombre);
    const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#exportar-bajar')]);
    comprobar(descarga.suggestedFilename() === caso.nombre, `${nombre}: se descarga como «${descarga.suggestedFilename()}»`);
    const archivo = path.join(salida, `${nombre}${ext}`);
    await descarga.saveAs(archivo);
    if (['.jpg', '.png'].includes(ext)) {
      // el navegador también lo abre
      const m = await pagina.evaluate(async ([i, e]) => {
        const { AlmacenOpfs } = await import('./almacen.js');
        const f = await (await AlmacenOpfs.abrir()).archivo(`proyectos/${i}/exportar${e}`);
        const b = await createImageBitmap(f);
        return `${b.width}×${b.height}`;
      }, [id, ext]);
      comprobar(datos.startsWith(`${m} px`), `${nombre}: Chromium lo abre (${m})`);
    }
    casos[nombre] = { archivo, origen: caso.origen, maxdim: caso.maxdim ?? null, estirar: Boolean(caso.estirar), bits: caso.bits };
  }
  // compartir: lo que diga el navegador (sin menú en Chromium de Linux: lo explica)
  const comparte = await pagina.evaluate(() => Boolean(navigator.share));
  comprobar(comparte ? await pagina.isVisible('#exportar-compartir') : await pagina.isVisible('#exportar-nota-compartir'),
    `compartir: ${comparte ? 'botón' : `sin menú de compartir, lo explica («${await pagina.textContent('#exportar-nota-compartir')}»)`}`);
  // solo queda el último archivo preparado
  const quedan = await pagina.evaluate(async (i) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await (await AlmacenOpfs.abrir()).listar(`proyectos/${i}`)).map((e) => e.nombre ?? e).filter((n) => String(n).startsWith('exportar'));
  }, id);
  comprobar(JSON.stringify(quedan) === JSON.stringify(['exportar.fit']), `en el proyecto solo queda el último: ${JSON.stringify(quedan)}`);
  fs.writeFileSync(path.join(salida, 'casos.json'), JSON.stringify(casos, null, 1));
  await pagina.evaluate(() => scrollTo(0, 0));
  await pagina.screenshot({ path: path.join(salida, 'exportar.png'), fullPage: true });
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
