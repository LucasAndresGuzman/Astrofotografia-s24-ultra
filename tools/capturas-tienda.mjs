// capturas-tienda.mjs — capturas e imágenes de la ficha de tienda (I3), con el motor real.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/capturas-tienda.sh): node tools/capturas-tienda.mjs URL TOMAS FICHA IDIOMA
//   Hace el recorrido de una persona (proyecto, importar, procesar, astrometría, editar, exportar)
//   en el sitio publicable y deja en FICHA/<es-ES|en-US>/images: phoneScreenshots/1…6.png de
//   1080×1920, icon.png de 512×512 y featureGraphic.png de 1024×500. Sale con 1 si algo falla.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, tomas, ficha, idioma] = process.argv.slice(2);
const TEXTOS = {
  es: { carpeta: 'es-ES', proyecto: 'Orión', buscar: 'orion', lema: 'Apila tus fotos del cielo<br>en el móvil' },
  en: { carpeta: 'en-US', proyecto: 'Orion', buscar: 'orion', lema: 'Stack your night-sky<br>photos on your phone' },
}[idioma];
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const salida = path.join(ficha, TEXTOS.carpeta, 'images');
fs.rmSync(path.join(salida, 'phoneScreenshots'), { recursive: true, force: true });
fs.mkdirSync(path.join(salida, 'phoneScreenshots'), { recursive: true });
const archivos = fs.readdirSync(tomas).filter((n) => n.endsWith('.jpg')).sort().map((n) => path.join(tomas, n));

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-tienda-'));
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: TEXTOS.carpeta, viewport: { width: 405, height: 720 }, deviceScaleFactor: 8 / 3, isMobile: true, hasTouch: true,
});
// Chrome de Android tiene menú de compartir y el de aquí no: la app enseña «Compartir» si existe
await ctx.addInitScript(() => {
  navigator.canShare = () => true;
  navigator.share = async () => {};
});
const p = await ctx.newPage();
const errores = [];
p.on('pageerror', (e) => errores.push(e.message));
let n = 0, rc = 0;
/** Lo que se ve en la pantalla del móvil, con `arriba` (un selector) al principio; si hay `fijo`, debajo de él. */
async function captura(arriba = null, fijo = null) {
  await p.evaluate(async ([s, fijo]) => {
    await document.fonts.ready;
    document.activeElement?.blur();
    const alto = fijo ? document.querySelector(fijo).offsetHeight : 0;
    const y = s ? document.querySelector(s).getBoundingClientRect().top + scrollY - alto - 12 : 0;
    scrollTo({ top: y, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 400));
  }, [arriba, fijo]);
  await p.screenshot({ path: path.join(salida, 'phoneScreenshots', `${++n}.png`), animations: 'disabled' });
}
// En Editar la vista previa se queda fija arriba: hay que dejar el control justo encima de la barra de abajo
async function tocar(sel) {
  await p.evaluate((s) => scrollBy({ top: document.querySelector(s).getBoundingClientRect().bottom - (innerHeight - 90), behavior: 'instant' }), sel);
  await p.click(sel);
}
const deslizar = (sel, v) => p.evaluate(([s, v]) => {
  const e = document.querySelector(s);
  e.value = v;
  for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
}, [sel, String(v)]);
const vista = (v) => p.waitForSelector(`.vista[data-vista="${v}"]:not([hidden])`, { state: 'attached' });
async function sinError(prefijo) {
  if (await p.isVisible(`#${prefijo}-error`)) throw new Error(`${prefijo}: ${await p.innerText(`#${prefijo}-error`)}`);
}
const previa = async () => {
  await p.waitForTimeout(700);   // la vista previa espera a que se deje de tocar
  await p.waitForFunction(() => document.getElementById('editar-previa').dataset.listo === 'si' ||
    !document.getElementById('editar-error').hidden, null, { timeout: 300_000 });
  await sinError('editar');
};

try {
  await p.goto(url);
  await p.waitForSelector('#estado-motor[data-estado="listo"]', { timeout: 120_000 });
  // catálogos de estrellas
  await p.goto(`${url}#/ajustes`);
  await p.click('#catalogos-descargar');
  await p.waitForSelector('#catalogos-borrar:not([hidden])', { timeout: 300_000 });
  // proyecto e importar
  await p.goto(`${url}#/proyectos`);
  await p.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  await p.click('#nuevo-proyecto');
  await p.fill('#dn-nombre', TEXTOS.proyecto);
  await p.press('#dn-nombre', 'Enter');
  await p.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await p.click('.proyecto a.abrir');
  await p.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  const id = await p.evaluate(() => location.hash.split('/').pop());
  const ir = async (v) => { await p.goto(`${url}#/${v}/${id}`); await vista(v); };
  await p.setInputFiles('#importar', archivos);
  await p.waitForFunction((k) => document.querySelectorAll('#revision-lista li').length === k, archivos.length);
  await p.click('#importar-ya');
  await p.waitForSelector('#importar-resultado:not([hidden])', { timeout: 120_000 });
  // procesar
  await ir('procesar');
  await p.waitForSelector('#procesar-empezar:not([disabled])', { timeout: 120_000 });
  await p.click('#procesar-empezar');
  await p.waitForSelector('#procesar-estado[data-estado="terminado"], #procesar-estado[data-estado="error"]', { state: 'attached', timeout: 600_000 });
  await sinError('procesar');
  console.log(`  ${idioma}: ${await p.textContent('#procesar-datos')}`);
  // astrometría (la cámara sale del EXIF de las fotos)
  await ir('astrometria');
  await p.fill('#astrometria-buscar', TEXTOS.buscar);
  await p.click('#astrometria-sugerencias button');
  await p.waitForSelector('#astrometria-resolver:not([disabled])', { timeout: 120_000 });
  await p.click('#astrometria-resolver');
  await p.waitForSelector('#astrometria-solucion:not([hidden]), #astrometria-error:not([hidden])', { timeout: 120_000 });
  await sinError('astrometria');
  // editar
  await ir('editar');
  await p.waitForSelector('#editar-cuerpo[data-listo="si"]', { state: 'attached' });
  await previa();
  await tocar('#editar-fondo-metodo [data-valor="auto"]');
  await previa();
  await tocar('#editar-ruido-metodo [data-valor="suave"]');
  await previa();
  await deslizar('#editar-controles input[id$="-fondo"]', 150);              // cielo más oscuro
  await previa();
  await deslizar('#editar-color-controles input[id$="-saturacion"]', 700);
  await previa();
  const antes = Number(await p.getAttribute('#editar-resultado', 'data-aplicados'));
  await tocar('#editar-aplicar');
  await p.waitForFunction((k) => Number(document.getElementById('editar-resultado').dataset.aplicados) > k ||
    !document.getElementById('editar-error').hidden, antes, { timeout: 600_000 });
  await sinError('editar');

  // 1. el resultado con los nombres del cielo
  await ir('visor');
  await p.waitForSelector('#visor-marco[data-listo="si"]', { state: 'attached' });
  for (let i = 0; i < 2; i++) await p.click('#visor-mas');   // que llene el ancho
  await p.waitForTimeout(1500);
  await captura('#visor-nombre');
  // 2. editar
  await ir('editar');
  await p.waitForSelector('#editar-cuerpo[data-listo="si"]', { state: 'attached' });
  await previa();
  await captura('#editar-paso-color', '.fija-edicion');
  // 3. el procesado
  await ir('procesar');
  await captura('#procesar-nombre');
  // 4. las tomas del proyecto
  await ir('proyecto');
  await p.waitForFunction(() => document.querySelectorAll('#grupos-tomas .miniatura[data-estado="lista"]').length >= 9, null, { timeout: 120_000 });
  await captura('#proyecto-nombre');
  // 5. exportar
  await ir('exportar');
  await p.waitForSelector('#exportar-cuerpo[data-listo="si"]', { state: 'attached' });
  await p.click('#exportar-preparar');
  await p.waitForSelector('#exportar-listo:not([hidden]), #exportar-error:not([hidden])', { timeout: 300_000 });
  await sinError('exportar');
  await captura('.etiqueta-paso:has(+ #exportar-formato)');
  const [baja] = await Promise.all([p.waitForEvent('download'), p.click('#exportar-bajar')]);
  const foto = path.join(perfil, 'foto.jpg');
  await baja.saveAs(foto);
  // 6. el modo rojo
  await p.click('#modo-rojo');
  await ir('visor');
  await p.waitForSelector('#visor-marco[data-listo="si"]', { state: 'attached' });
  for (let i = 0; i < 2; i++) await p.click('#visor-mas');
  await p.waitForTimeout(1500);
  await captura('#visor-nombre');
  if (errores.length) throw new Error(`errores en la página: ${errores.join(' | ')}`);

  // icono y gráfico de funciones
  const svg = fs.readFileSync(path.join(RAIZ, 'web', 'app', 'icono.svg'), 'utf8');
  const pintar = async (ancho, alto, html, archivo) => {
    const c = await chromium.launch();
    const h = await c.newPage({ viewport: { width: ancho, height: alto } });
    await h.setContent(`<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:${ancho}px;height:${alto}px;overflow:hidden;background:#0b0e14;color:#fff;font-family:Inter,Roboto,sans-serif}svg{display:block}</style>${html}`);
    await h.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); });
    await h.screenshot({ path: path.join(salida, archivo) });
    await c.close();
  };
  await pintar(512, 512, svg, 'icon.png');
  const datos = `data:image/jpeg;base64,${fs.readFileSync(foto).toString('base64')}`;
  await pintar(1024, 500, `<style>
    .foto{position:absolute;right:0;top:0;width:640px;height:500px;object-fit:cover;object-position:50% 42%;-webkit-mask-image:linear-gradient(90deg,transparent,#000 45%)}
    .t{position:absolute;left:72px;top:50%;transform:translateY(-50%)} .t svg{width:104px;height:104px;border-radius:24px}
    h1{font-size:76px;letter-spacing:.02em;margin:22px 0 10px;line-height:1} p{font-size:29px;line-height:1.3;color:#cfd8ea}
    </style><img class="foto" src="${datos}"><div class="t">${svg}<h1>ASTRO</h1><p>${TEXTOS.lema}</p></div>`, 'featureGraphic.png');
  console.log(`  ${idioma}: ${n} capturas, icono y gráfico en ${path.relative(RAIZ, salida)}`);
} catch (e) {
  console.error(`FALLO ${idioma}: ${e.message}`);
  await p.screenshot({ path: path.join(tomas, '..', `fallo-${idioma}.png`), fullPage: true }).catch(() => {});
  rc = 1;
} finally {
  await ctx.close();
  fs.rmSync(perfil, { recursive: true, force: true });
}
process.exit(rc);
