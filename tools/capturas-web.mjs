// capturas-web.mjs — capturas de referencia de la interfaz (E1), como Roborazzi en Android.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/capturas-web.sh): node tools/capturas-web.mjs URL SALIDA [REFERENCIAS]
//   Abre la interfaz con el motor simulado (web/pruebas/motor-simulado.js, por el mismo hueco
//   que el motor nativo de la app) y captura cada estado en móvil y escritorio, con el tema
//   oscuro y el rojo nocturno: SALIDA/<vista>-<tema>-<estado>.png. Recorre la página de
//   apilado (W10), los ajustes (E1) y los proyectos (E3: vacío, lista, crear con nombre
//   repetido, renombrar, borrar y recargar), comprobando cada paso.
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

// Proyectos de ejemplo con fechas fijas (en el OPFS de la página, como los dejaría E2)
async function sembrarProyectos(pagina) {
  await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const a = await AlmacenOpfs.abrir();
    const nuevo = (fecha) => new Proyectos(a, { reloj: () => new Date(fecha) });
    const tomas = (n, pre) => Array.from({ length: n }, (_, i) =>
      new File([new Uint8Array(100_000)], `${pre}_${String(i + 1).padStart(3, '0')}.fits`));
    const ple = await nuevo('2026-12-10T22:15:00+01:00').crear('Pléyades');
    const and = await nuevo('2026-12-12T23:40:00+01:00').crear('M31 Andrómeda');
    await nuevo('2026-12-12T23:50:00+01:00').añadirTomas(and.id, 'lights', tomas(40, 'light'));
    const ori = await nuevo('2026-12-14T19:00:00+01:00').crear('M42 Orión');
    const r = nuevo('2026-12-14T20:05:00+01:00');
    await r.añadirTomas(ori.id, 'lights', tomas(20, 'light'));
    await r.añadirTomas(ori.id, 'darks', tomas(10, 'dark'));
    await r.añadirTomas(ori.id, 'flats', tomas(15, 'flat'));
    await r.añadirTomas(ori.id, 'biases', tomas(30, 'bias'));
    await a.escribir('proyectos/p-roto/proyecto.json', '{ roto');
    return ple.id;
  });
}

const nombresLista = (pagina) => pagina.$$eval('.proyecto .nombre-proyecto', (l) => l.map((x) => x.textContent));
async function listaLista(pagina) {
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
}

async function flujoProyectos(pagina, pref, tema) {
  await pagina.click('.navegacion a[data-vista="proyectos"]');
  await pagina.waitForSelector('.vista[data-vista="proyectos"]:not([hidden])');
  await listaLista(pagina);
  comprobar(await pagina.isVisible('#proyectos-vacio'), 'proyectos: sin proyectos, explica qué es uno');
  await capturar(pagina, `${pref}-proyectos-vacio`, tema);

  await sembrarProyectos(pagina);
  await pagina.reload();
  await pagina.waitForSelector('.vista[data-vista="proyectos"]:not([hidden])');
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 4);
  igualTexto(await nombresLista(pagina), ['M42 Orión', 'M31 Andrómeda', 'Pléyades', 'p-roto'], 'proyectos: orden por modificación');
  igualTexto(await pagina.$$eval('.proyecto .recuento', (l) => l.map((x) => x.textContent)),
    ['20 luz · 10 oscuras · 15 planas · 30 bias', '40 luz', 'Sin tomas todavía'], 'proyectos: recuentos');
  comprobar(await pagina.isVisible('.proyecto[data-id="p-roto"] .chip') &&
    !(await pagina.$('.proyecto[data-id="p-roto"] [data-accion="renombrar"]')), 'proyectos: el dañado se marca y solo se puede borrar');
  comprobar(await pagina.isHidden('#proyectos-vacio'), 'proyectos: sin el texto de vacío');
  await capturar(pagina, `${pref}-proyectos-lista`, tema);

  // crear: nombre repetido (sin distinguir mayúsculas) → error y el diálogo sigue abierto
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', 'm42 orión');
  await pagina.click('#dn-aceptar');
  await pagina.waitForSelector('#dn-error:not([hidden])');
  comprobar(await pagina.isVisible('#dialogo-nombre') && (await pagina.textContent('#dn-error')).includes('M42 Orión'),
    'crear: nombre repetido avisa y no cierra');
  await capturar(pagina, `${pref}-proyectos-nuevo-error`, tema);
  await pagina.fill('#dn-nombre', 'NGC 7000 Norteamérica');
  comprobar(await pagina.isHidden('#dn-error'), 'crear: el error se quita al escribir');
  await pagina.press('#dn-nombre', 'Enter');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 5);
  igualTexto((await nombresLista(pagina))[0], 'NGC 7000 Norteamérica', 'crear: el nuevo sale el primero');

  // nombre vacío: aviso propio (no la burbuja nativa, que sería gris en el modo rojo)
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', '   ');
  await pagina.press('#dn-nombre', 'Enter');
  await pagina.waitForSelector('#dn-error:not([hidden])');
  comprobar((await pagina.textContent('#dn-error')) === 'El proyecto necesita un nombre.', 'crear: nombre vacío avisa');
  await pagina.keyboard.press('Escape');

  // cancelar no crea nada; Escape cierra
  await pagina.click('#nuevo-proyecto');
  await pagina.fill('#dn-nombre', 'No crear');
  await pagina.click('#dialogo-nombre button[value="cancelar"]');
  await pagina.click('#nuevo-proyecto');
  await pagina.keyboard.press('Escape');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  comprobar((await nombresLista(pagina)).length === 5, 'crear: Cancelar y Escape no crean nada');

  // renombrar: el diálogo trae el nombre actual
  await pagina.click('.proyecto:has-text("M31 Andrómeda") [data-accion="renombrar"]');
  comprobar(await pagina.inputValue('#dn-nombre') === 'M31 Andrómeda' &&
    await pagina.textContent('#dn-aceptar') === 'Guardar', 'renombrar: trae el nombre actual');
  await pagina.fill('#dn-nombre', 'M31 Galaxia de Andrómeda');
  await pagina.click('#dn-aceptar');
  await pagina.waitForSelector('#dialogo-nombre', { state: 'hidden' });
  await pagina.waitForFunction(() => document.querySelector('.proyecto .nombre-proyecto')?.textContent === 'M31 Galaxia de Andrómeda');
  comprobar(await pagina.textContent('.proyecto:has-text("M31 Galaxia") .recuento') === '40 luz', 'renombrar: conserva las tomas');

  // borrar: avisa de cuántas tomas y cuánto ocupan; Cancelar no borra
  await pagina.click('.proyecto:has-text("M42 Orión") [data-accion="borrar"]');
  await pagina.waitForSelector('#dialogo-borrar[open]');
  comprobar((await pagina.textContent('#db-texto')).includes('75 tomas (7,5 MB)'), 'borrar: dice cuántas tomas y cuánto ocupan');
  comprobar(await pagina.evaluate(() => document.activeElement?.value) === 'cancelar', 'borrar: el foco empieza en Cancelar');
  await capturar(pagina, `${pref}-proyectos-borrar`, tema);
  await pagina.click('#dialogo-borrar button[value="cancelar"]');
  comprobar((await nombresLista(pagina)).includes('M42 Orión'), 'borrar: Cancelar no borra');
  await pagina.click('.proyecto:has-text("M42 Orión") [data-accion="borrar"]');
  await pagina.click('#db-aceptar');
  await pagina.waitForSelector('#dialogo-borrar', { state: 'hidden' });
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 4);
  await pagina.click('.proyecto[data-id="p-roto"] [data-accion="borrar"]');
  await pagina.click('#db-aceptar');
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 3);
  const enDisco = await pagina.evaluate(async () => {
    const r = [];
    for await (const [n] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('proyectos')).entries()) r.push(n);
    return r.length;
  });
  comprobar(enDisco === 3, 'borrar: las carpetas desaparecen del OPFS');

  // todo sigue ahí al recargar
  await pagina.reload();
  await pagina.waitForFunction(() => document.querySelectorAll('.proyecto').length === 3);
  igualTexto(await nombresLista(pagina), ['M31 Galaxia de Andrómeda', 'NGC 7000 Norteamérica', 'Pléyades'], 'al recargar, los proyectos siguen');
}

function igualTexto(a, b, texto) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  comprobar(x === y, x === y ? texto : `${texto}: ${x} ≠ ${y}`);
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
      // fecha fija (la de los proyectos creados en la prueba); los temporizadores siguen
      await ctx.clock.setFixedTime(new Date('2026-12-14T21:30:00+01:00'));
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

      await flujoProyectos(pagina, pref, tema);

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
