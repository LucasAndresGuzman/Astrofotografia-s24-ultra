// test-pagina-web.mjs — prueba de extremo a extremo de la página de apilado (W10) en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-pagina-web.sh): node tools/test-pagina-web.mjs URL CARPETA_TOMAS SALIDA [--ejemplo-movil]
//   --ejemplo-movil (W12): en la vista móvil usa el botón de tomas de ejemplo en vez del selector.
//   Para cada vista (móvil y escritorio): abre la página, elige las tomas, apila, comprueba la
//   vista previa, descarga el FITS y el PNG y guarda capturas en SALIDA/<vista>/. En escritorio
//   además cancela un apilado a mitad y vuelve a apilar. Desde W11b la página trabaja en OPFS:
//   se comprueba qué deja en el disco del navegador y que al recargar se borra la sesión vieja.
//   Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, carpetaTomas, salida, modo] = process.argv.slice(2);
const tomas = fs.readdirSync(carpetaTomas).filter((n) => /\.fits?$/.test(n)).sort()
  .map((n) => path.join(carpetaTomas, n));

const VISTAS = {
  movil: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  escritorio: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 },
};

// carpetas de primer nivel del OPFS de la página y su contenido
const contenidoOpfs = (pagina) => pagina.evaluate(async () => {
  const raiz = await navigator.storage.getDirectory();
  const r = {};
  for await (const [n, h] of raiz.entries()) {
    if (h.kind !== 'directory') continue;
    r[n] = [];
    for await (const [m] of h.entries()) r[n].push(m);
    r[n].sort();
  }
  return r;
});

// cuota y uso del almacenamiento del origen (OPFS), en MB
const almacenamiento = (pagina) => pagina.evaluate(async () => {
  const e = await navigator.storage.estimate();
  return `cuota ${(e.quota / 1e6).toFixed(0)} MB, uso ${(e.usage / 1e6).toFixed(0)} MB`;
});

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

// CHROMIUM=ruta: otro Chrome (p. ej. Chrome for Testing de otra versión, W12)
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
// Perfil persistente por vista, como el Chrome normal del móvil: OPFS en disco. Los contextos
// normales de Playwright son de incógnito, con OPFS en memoria y un límite real mucho menor
// que la cuota que anuncian (en CI, con 7 GB de RAM, QuotaExceededError al alinear; W12).
// INCOGNITO=1 vuelve a ese modo.
const incognito = process.env.INCOGNITO === '1';
const navegador = incognito ? await chromium.launch(ejecutable) : null;
// la página elige el idioma del navegador (E15); la prueba mira textos en español
async function abrirContexto(opciones) {
  opciones = { locale: 'es-ES', ...opciones };
  if (incognito) return navegador.newContext(opciones);
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-prueba-'));
  return chromium.launchPersistentContext(perfil, { ...ejecutable, ...opciones });
}
let rc = 0;
let paginaActual = null, dirActual = null, consolaActual = [];
try {
  for (const [nombre, opciones] of Object.entries(VISTAS)) {
    console.log(`== ${nombre} (${opciones.viewport.width}×${opciones.viewport.height})`);
    const dir = path.join(salida, nombre);
    fs.mkdirSync(dir, { recursive: true });
    const ctx = await abrirContexto({ ...opciones, acceptDownloads: true });
    const pagina = await ctx.newPage();
    paginaActual = pagina; dirActual = dir;
    const errores = [];
    const consola = [];   // avisos y errores, para el informe de fallo
    consolaActual = consola;
    pagina.on('pageerror', (e) => errores.push(e.message));
    pagina.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') consola.push(`${m.type()}: ${m.text()}`);
      if (m.type() === 'error' || m.text().includes('OPFS no disponible')) errores.push(m.text());
    });
    const captura = (n) => pagina.screenshot({ path: path.join(dir, n), fullPage: true });

    const t0 = Date.now();
    await pagina.goto(url);
    await pagina.waitForSelector('#estado-motor[data-estado="listo"]', { timeout: 60_000 });
    comprobar(true, `motor listo en ${Date.now() - t0} ms (${await pagina.textContent('#version')})`);
    comprobar(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (crossOriginIsolated)');
    // por el menú: la raíz del sitio redirige a app/ y pierde el #/apilar
    comprobar(await pagina.isVisible('.vista[data-vista="proyectos"]'), 'se abre en Proyectos');
    await pagina.click('.navegacion a[data-vista="apilar"]');
    console.log(`  info almacenamiento: ${await almacenamiento(pagina)}`);
    comprobar(await pagina.isDisabled('#apilar'), 'Apilar desactivado sin fotos');
    await captura('1-inicio.png');

    if (nombre === 'movil' && modo === '--ejemplo-movil') {
      const te = Date.now();
      await pagina.click('#ejemplo');
      await pagina.waitForFunction(() => !document.getElementById('apilar').disabled, null, { timeout: 120_000 });
      comprobar(true, `tomas de ejemplo generadas y cargadas en ${((Date.now() - te) / 1000).toFixed(1)} s`);
    } else {
      await pagina.setInputFiles('#fotos', tomas);
    }
    await pagina.waitForFunction(() => !document.getElementById('apilar').disabled, null, { timeout: 60_000 });
    const resumen = await pagina.textContent('#resumen-fotos');
    comprobar(resumen.startsWith(`${tomas.length} fotos`), `fotos cargadas: "${resumen}"`);
    comprobar(!(await pagina.isChecked('#debayer')), 'debayer desmarcado para FITS');
    await captura('2-fotos.png');

    if (nombre === 'escritorio' && !incognito) {
      // elegir otras fotos sustituye las de antes, también si repiten nombre (H3b: el motor las
      // escribía a continuación y no podía borrarlas)
      const enDisco = () => pagina.evaluate(async () => {
        const r = [];
        const ver = async (d) => { for await (const [n, h] of d.entries()) {
          if (h.kind === 'directory') { if (n === 'lights') for await (const [m, f] of h.entries()) r.push([m, (await f.getFile()).size]); else await ver(h); }
        } };
        await ver(await navigator.storage.getDirectory());
        return JSON.stringify(r.sort());
      });
      const esperadas = (l) => JSON.stringify(l.map((f) => [path.basename(f), fs.statSync(f).size]).sort());
      for (const grupo of [tomas.slice(0, 3), tomas]) {
        await pagina.setInputFiles('#fotos', grupo);
        await pagina.waitForFunction((n) => !document.getElementById('apilar').disabled && document.getElementById('resumen-fotos').textContent.startsWith(`${n} fotos`), grupo.length, { timeout: 60_000 });
        const hay = await enDisco();
        comprobar(hay === esperadas(grupo), `elegir otras ${grupo.length} fotos: en el disco, solo esas y enteras${hay === esperadas(grupo) ? '' : ` (${hay})`}`);
      }
    }

    if (nombre === 'escritorio') {
      // cancelar durante la alineación y volver a apilar
      await pagina.click('#apilar');
      // sin esperar más: en una máquina rápida la alineación dura ~1 s y con medio segundo de
      // espera el apilado llegaba a terminar antes de cancelar (CI con 4 núcleos, W12)
      await pagina.waitForSelector('#etapas [data-etapa="alinear"][data-estado="activa"]', { timeout: 60_000 });
      await pagina.click('#cancelar');
      await pagina.waitForFunction(() => !document.getElementById('apilar').disabled, null, { timeout: 60_000 });
      const aviso = await pagina.textContent('#aviso');
      comprobar(aviso.includes('cancelado'), `cancelar: "${aviso}"`);
      comprobar(await pagina.isHidden('#resultado'), 'sin resultado tras cancelar');
      await captura('3-cancelado.png');
    }

    const t1 = Date.now();
    await pagina.click('#apilar');
    await pagina.waitForSelector('#etapas [data-etapa="apilar"][data-estado="activa"]', { timeout: 120_000 });
    await pagina.waitForTimeout(1500);
    await captura('4-apilando.png');
    await pagina.waitForSelector('#resultado:not([hidden])', { timeout: 300_000 });
    comprobar(true, `apilado en ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    const datos = await pagina.textContent('#datos-resultado');
    comprobar(datos.includes(`${tomas.length} de ${tomas.length} fotos alineadas`), `datos: "${datos}"`);

    // la vista previa: tamaño y que no sea una imagen plana
    const vista = await pagina.evaluate(() => {
      const img = document.getElementById('vista');
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let s = 0, s2 = 0, brillantes = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
        s += v; s2 += v * v;
        if (v > 200) brillantes++;
      }
      const media = s / n;
      return { ancho: c.width, alto: c.height, media, sigma: Math.sqrt(s2 / n - media * media), brillantes };
    });
    comprobar(vista.ancho > 0 && vista.alto > 0, `vista previa ${vista.ancho}×${vista.alto}`);
    comprobar(vista.media > 20 && vista.media < 120,
      `fondo estirado: media ${vista.media.toFixed(1)}, sigma ${vista.sigma.toFixed(1)}`);
    comprobar(vista.brillantes > 50, `estrellas visibles: ${vista.brillantes} píxeles > 200`);
    await captura('5-resultado.png');

    for (const [boton, archivo] of [['#bajar-fits', 'apilado.fit'], ['#bajar-png', 'apilado-estirado.png']]) {
      const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click(boton)]);
      comprobar(descarga.suggestedFilename() === archivo, `descarga ${archivo}`);
      await descarga.saveAs(path.join(dir, archivo));
    }
    // OPFS: una sola carpeta de sesión, con las fotos y los resultados pero sin los intermedios
    const sesiones = Object.entries(await contenidoOpfs(pagina)).filter(([n]) => n.startsWith('sesion-'));
    comprobar(sesiones.length === 1, `OPFS: ${sesiones.length} carpeta de sesión (${sesiones.map(([n]) => n)})`);
    const [sesion, archivos] = sesiones[0];
    comprobar(archivos.includes('lights') && archivos.includes('result.fit') && !archivos.includes('process'),
      `OPFS: la sesión tiene ${archivos.join(', ')} (sin process)`);
    // al recargar, la sesión anterior queda libre y el arranque la borra
    await pagina.reload();
    await pagina.waitForSelector('#estado-motor[data-estado="listo"]', { timeout: 60_000 });
    const tras = Object.keys(await contenidoOpfs(pagina)).filter((n) => n.startsWith('sesion-'));
    comprobar(tras.length === 1 && tras[0] !== sesion, `recargar: sesión vieja borrada, nueva ${tras[0]}`);

    const avisos = consola.filter((l) => l.startsWith('warning:'));
    for (const a of new Set(avisos.map((l) => l.split('\n')[0]))) console.log(`  info ${a}`);
    comprobar(errores.length === 0, `sin errores en la consola${errores.length ? ': ' + errores.join(' | ') : ''}`);
    await ctx.close();
  }
  console.log('FIN OK');
} catch (e) {
  console.log(e.message);
  rc = 1;
  // estado de la página al fallar: captura, aviso, progreso, etapas y final del registro
  if (paginaActual) {
    try {
      await paginaActual.screenshot({ path: path.join(dirActual, 'fallo.png'), fullPage: true });
      const estado = await paginaActual.evaluate(() => ({
        aviso: document.getElementById('aviso')?.textContent,
        progreso: document.getElementById('texto-progreso')?.textContent,
        etapas: [...document.querySelectorAll('#etapas li')].map((li) => `${li.dataset.etapa}=${li.dataset.estado ?? '-'}`).join(' '),
        registro: (document.getElementById('registro')?.textContent ?? '').split('\n').slice(-40).join('\n'),
      }));
      console.log(`  aviso: ${estado.aviso}\n  progreso: ${estado.progreso}\n  etapas: ${estado.etapas}`);
      console.log(`  almacenamiento: ${await almacenamiento(paginaActual)}`);
      if (consolaActual.length)
        console.log('  avisos y errores de la consola:\n' + consolaActual.slice(-30).join('\n').replace(/^/gm, '    '));
      console.log('  últimas líneas del registro de Siril:\n' + estado.registro.replace(/^/gm, '    '));
    } catch (e2) {
      console.log(`  (no se pudo leer el estado de la página: ${e2.message})`);
    }
  }
} finally {
  await navegador?.close();
}
process.exit(rc);
