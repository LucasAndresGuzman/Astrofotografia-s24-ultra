// capturas-web.mjs — capturas de referencia de la interfaz (E1), como Roborazzi en Android.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/capturas-web.sh): node tools/capturas-web.mjs URL SALIDA [REFERENCIAS]
//   Abre la interfaz con el motor simulado (web/pruebas/motor-simulado.js, por el mismo hueco
//   que el motor nativo de la app) y captura cada estado en móvil y escritorio, con el tema
//   oscuro y el rojo nocturno: SALIDA/<vista>-<tema>-<estado>.png.
//   Comprueba además:
//     - que no hay errores de JavaScript;
//     - que en modo rojo ningún píxel lleva verde ni azul (G y B ≤ 8 de 255);
//     - con REFERENCIAS, que cada captura coincide con la de referencia: mismo tamaño y como
//       mucho 0,1 % de píxeles distintos (más de 16 en algún canal).
//   Sale con 1 si algo falla.
import { createRequire } from 'module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, salida, referencias] = process.argv.slice(2);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const simulado = fs.readFileSync(path.join(RAIZ, 'web/pruebas/motor-simulado.js'), 'utf8');

const VISTAS = {
  movil: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true },
  escritorio: { viewport: { width: 1280, height: 900 } },
};
const TEMAS = ['oscuro', 'rojo'];
// 20 "tomas" de 2 MB (el motor simulado solo mira el nombre; Playwright admite 50 MB en total)
const TOMAS = Array.from({ length: 20 }, (_, i) => ({
  name: `light_${String(i + 1).padStart(3, '0')}.fits`, mimeType: 'image/fits', buffer: Buffer.alloc(2880 * 690),
}));

let fallos = 0;
function comprobar(cond, texto) {
  if (cond) console.log(`  OK   ${texto}`);
  else { console.log(`  FALLO ${texto}`); fallos++; }
}

fs.mkdirSync(salida, { recursive: true });
const navegador = await chromium.launch();
// página auxiliar para analizar PNG con canvas (sin dependencias de npm)
const analista = await (await navegador.newContext()).newPage();
async function analizar(png, refPng) {
  return analista.evaluate(async ([a, b]) => {
    const pixeles = async (b64) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      return { w: bmp.width, h: bmp.height, d: g.getImageData(0, 0, bmp.width, bmp.height).data };
    };
    const A = await pixeles(a);
    let noRojos = 0;
    for (let i = 0; i < A.d.length; i += 4) if (A.d[i + 1] > 8 || A.d[i + 2] > 8) noRojos++;
    const r = { w: A.w, h: A.h, noRojos };
    if (b) {
      const B = await pixeles(b);
      r.ref = `${B.w}×${B.h}`;
      if (A.w === B.w && A.h === B.h) {
        let distintos = 0;
        for (let i = 0; i < A.d.length; i += 4)
          if (Math.abs(A.d[i] - B.d[i]) > 16 || Math.abs(A.d[i + 1] - B.d[i + 1]) > 16 || Math.abs(A.d[i + 2] - B.d[i + 2]) > 16) distintos++;
        r.distintos = distintos / (A.w * A.h);
      }
    }
    return r;
  }, [png.toString('base64'), refPng?.toString('base64')]);
}

async function capturar(pagina, nombre, tema) {
  // sin animaciones ni cursor; espera a las fuentes para que el texto salga igual siempre
  await pagina.evaluate(() => document.fonts.ready);
  // página entera: se agranda la ventana hasta la altura de la página en vez de fullPage, que
  // dejaría la barra de navegación fija del móvil a media página
  const ventana = pagina.viewportSize();
  const alto = await pagina.evaluate(() => document.documentElement.scrollHeight);
  if (alto > ventana.height) await pagina.setViewportSize({ width: ventana.width, height: alto });
  const png = await pagina.screenshot({ animations: 'disabled', caret: 'hide' });
  if (alto > ventana.height) await pagina.setViewportSize(ventana);
  const archivo = path.join(salida, `${nombre}.png`);
  fs.writeFileSync(archivo, png);
  const ref = referencias && fs.existsSync(path.join(referencias, `${nombre}.png`))
    ? fs.readFileSync(path.join(referencias, `${nombre}.png`)) : null;
  const a = await analizar(png, ref);
  console.log(`  ·    ${nombre}.png (${a.w}×${a.h})`);
  if (tema === 'rojo') comprobar(a.noRojos === 0, `${nombre}: solo luz roja (${a.noRojos} píxeles con verde o azul)`);
  // control de la comprobación anterior: en el tema oscuro sí tiene que encontrar verde/azul
  else comprobar(a.noRojos > 0, `${nombre}: (control) el tema oscuro sí tiene verde y azul`);
  if (referencias) {
    if (!ref) comprobar(false, `${nombre}: falta la referencia`);
    else if (a.distintos === undefined) comprobar(false, `${nombre}: tamaño ${a.w}×${a.h}, la referencia mide ${a.ref}`);
    else comprobar(a.distintos <= 0.001, `${nombre}: igual que la referencia (${(a.distintos * 100).toFixed(3)} % distinto)`);
  }
}

try {
  for (const [vista, opciones] of Object.entries(VISTAS)) {
    for (const tema of TEMAS) {
      console.log(`== ${vista} · ${tema}`);
      const ctx = await navegador.newContext({ ...opciones, deviceScaleFactor: 1, locale: 'es-ES',
        timezoneId: 'Europe/Madrid', colorScheme: 'dark', reducedMotion: 'reduce' });
      await ctx.addInitScript(simulado);
      // reloj parado: el tiempo del apilado sale siempre "0.0 s" en las capturas
      await ctx.addInitScript(() => { performance.now = () => 0; });
      await ctx.addInitScript((t) => localStorage.setItem('siril-tema', t), tema);
      const pagina = await ctx.newPage();
      const errores = [];
      pagina.on('pageerror', (e) => errores.push(e.message));
      pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
      const pref = `${vista}-${tema}`;

      await pagina.goto(`${url}#/apilar`);
      await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
      comprobar(await pagina.evaluate(() => document.documentElement.dataset.tema) === tema, `tema ${tema} aplicado`);
      await capturar(pagina, `${pref}-apilar-inicio`, tema);

      await pagina.setInputFiles('#fotos', TOMAS);
      await pagina.waitForSelector('#resumen-fotos:not([hidden])');
      await pagina.waitForSelector('#apilar:not([disabled])');
      await capturar(pagina, `${pref}-apilar-fotos`, tema);

      const enPausa = pagina.evaluate(() => SirilSimulado.pausarEn(/^register/));
      await pagina.click('#apilar');
      await enPausa;
      await pagina.waitForSelector('#etapas [data-etapa="alinear"][data-estado="activa"]');
      await capturar(pagina, `${pref}-apilar-en-curso`, tema);
      await pagina.evaluate(() => SirilSimulado.reanudar());
      await pagina.waitForSelector('#resultado:not([hidden])');
      await pagina.waitForFunction(() => document.getElementById('vista').complete);
      await pagina.evaluate(() => scrollTo(0, 0));
      await capturar(pagina, `${pref}-apilar-resultado`, tema);

      await pagina.evaluate(() => SirilSimulado.fallarEn(/^register/));
      await pagina.click('#apilar');
      await pagina.waitForSelector('#aviso:not([hidden])');
      await pagina.waitForSelector('#apilar:not([disabled])');
      await capturar(pagina, `${pref}-apilar-error`, tema);

      // navegación: el enlace de Ajustes abre su vista y Atrás vuelve a Apilar
      await pagina.click('.navegacion a[data-vista="ajustes"]');
      await pagina.waitForSelector('.vista[data-vista="ajustes"]:not([hidden])');
      await pagina.waitForFunction(() => document.querySelector('[data-dato="hilos"]').textContent !== '—');
      comprobar(await pagina.isHidden('.vista[data-vista="apilar"]'), 'Ajustes abre su vista y oculta Apilar');
      comprobar(await pagina.isChecked(`input[name="tema"][value="${tema}"]`), 'Ajustes marca el tema actual');
      await capturar(pagina, `${pref}-ajustes`, tema);
      await pagina.goBack();
      await pagina.waitForSelector('.vista[data-vista="apilar"]:not([hidden])');
      comprobar(await pagina.isVisible('#resultado') === false && await pagina.isVisible('#aviso'),
        'Atrás vuelve a Apilar con su estado');

      // el botón de la luna cambia de tema y lo guarda
      await pagina.click('#modo-rojo');
      const otro = tema === 'rojo' ? 'oscuro' : 'rojo';
      comprobar(await pagina.evaluate(() => document.documentElement.dataset.tema) === otro &&
        await pagina.evaluate(() => localStorage.getItem('siril-tema')) === otro, `la luna cambia a ${otro} y lo guarda`);

      comprobar(errores.length === 0, `sin errores de JavaScript${errores.length ? ': ' + errores.join(' | ') : ''}`);
      await ctx.close();
    }
  }
  // el tema guardado se aplica al volver, antes de pintar (script en línea de index.html)
  console.log('== tema recordado');
  const ctx = await navegador.newContext({ viewport: { width: 412, height: 915 } });
  await ctx.addInitScript(simulado);
  const pagina = await ctx.newPage();
  await pagina.goto(`${url}#/apilar`);
  await pagina.click('#modo-rojo');
  await pagina.reload({ waitUntil: 'commit' });
  await pagina.waitForSelector('html[data-tema]', { state: 'attached' });
  comprobar(await pagina.evaluate(() => document.documentElement.dataset.tema) === 'rojo', 'al recargar sigue en rojo');
  await ctx.close();
} catch (e) {
  console.log(`FALLO ${e.stack ?? e}`);
  fallos++;
} finally {
  await navegador.close();
}
console.log(fallos ? `${fallos} fallo(s)` : 'Capturas OK');
process.exit(fallos ? 1 : 0);
