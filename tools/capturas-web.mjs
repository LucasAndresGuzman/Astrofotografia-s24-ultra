// capturas-web.mjs — capturas de referencia de la interfaz (E1), como Roborazzi en Android.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/capturas-web.sh): node tools/capturas-web.mjs URL SALIDA [REFERENCIAS]
//   Abre la interfaz con el motor simulado (web/pruebas/motor-simulado.js, por el mismo hueco
//   que el motor nativo de la app) y captura cada estado en móvil y escritorio, con el tema
//   oscuro y el rojo nocturno: SALIDA/<vista>-<tema>-<estado>.png. Recorre la página de
//   apilado (W10), los ajustes (E1) y los proyectos (E3: vacío, lista, crear con nombre
//   repetido, renombrar, borrar y recargar) e importar 50 fotos a un proyecto (E4:
//   clasificación, cambio a mano, cancelar a mitad, repetidas y archivos en OPFS),
//   comprobando cada paso.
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
  // las miniaturas (E5) se dibujan al verse: esperar a las que ahora están a la vista
  await pagina.waitForFunction(() => !document.querySelector('.vista:not([hidden]) .miniatura[data-estado="pendiente"]'));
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

// 50 fotos para importar (E4) + un archivo que no es foto. Cada una ocupa 100 000 bytes.
function fitsBuffer(tarjetas) {
  const t = (c, v) => (c.padEnd(8) + '= ' + v).padEnd(80);
  let h = t('SIMPLE', 'T'.padStart(20)) + t('BITPIX', '16'.padStart(20)) + t('NAXIS', '0'.padStart(20));
  for (const [c, v] of Object.entries(tarjetas)) h += t(c, `'${v.padEnd(8)}'`);
  h = (h + 'END'.padEnd(80)).padEnd(2880);
  return Buffer.concat([Buffer.from(h, 'latin1'), Buffer.alloc(100_000 - 2880)]);
}
const n3 = (i) => String(i + 1).padStart(3, '0');
const FOTOS_IMPORTAR = [
  ...Array.from({ length: 20 }, (_, i) => ({ name: `M42_${n3(i)}.fits`, mimeType: 'image/fits', buffer: fitsBuffer({ IMAGETYP: 'Light Frame' }) })),
  ...Array.from({ length: 10 }, (_, i) => ({ name: `dark_${n3(i)}.cr2`, mimeType: 'image/x-canon-cr2', buffer: Buffer.alloc(100_000) })),
  ...Array.from({ length: 15 }, (_, i) => ({ name: `IMG_${n3(i + 100)}.fits`, mimeType: 'image/fits', buffer: fitsBuffer({ IMAGETYP: 'Flat Field' }) })),
  ...Array.from({ length: 4 }, (_, i) => ({ name: `bias_${n3(i)}.dng`, mimeType: 'image/x-adobe-dng', buffer: Buffer.alloc(100_000) })),
  { name: 'IMG_9999.dng', mimeType: 'image/x-adobe-dng', buffer: Buffer.alloc(100_000) },  // sin pistas → a mano
  { name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('apuntes de la noche') },
];

async function revisar(pagina) {
  await pagina.setInputFiles('#importar', FOTOS_IMPORTAR);
  await pagina.waitForFunction(() => document.querySelectorAll('#revision-lista li').length === 50);
  // la foto sin pistas se pasa a bias a mano
  await pagina.click('#revision-lista li:has-text("IMG_9999.dng") button[data-valor="biases"]');
}

async function flujoImportar(pagina, pref, tema) {
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForSelector('.vista[data-vista="proyecto"]:not([hidden])');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  comprobar(await pagina.textContent('#proyecto-nombre') === 'Pléyades' &&
    await pagina.getAttribute('.navegacion a[data-vista="proyectos"]', 'aria-current') === 'page',
  'proyecto: se abre desde la lista y la pestaña Proyectos sigue marcada');
  igualTexto(await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent)),
    ['0 luz', '0 oscuras', '0 planas', '0 bias'], 'proyecto: recuento vacío');
  await capturar(pagina, `${pref}-proyecto-vacio`, tema);

  // revisión: tipo propuesto y motivo de cada foto
  await pagina.setInputFiles('#importar', FOTOS_IMPORTAR);
  await pagina.waitForFunction(() => document.querySelectorAll('#revision-lista li').length === 50);
  igualTexto(await pagina.textContent('#revision-resumen strong'),
    '50 fotos · 5 MB: 21 luz · 10 oscuras · 15 planas · 4 bias', 'revisión: resumen de lo propuesto');
  comprobar((await pagina.textContent('#revision-resumen')).includes('Se ignora 1 archivo que no es una foto: notas.txt'), 'revisión: el .txt se ignora y se dice');
  const motivo = (n) => pagina.textContent(`#revision-lista li:has-text("${n}") .motivo`);
  igualTexto([await motivo('M42_001.fits'), await motivo('dark_001.cr2'), await motivo('IMG_101.fits'), await motivo('IMG_9999.dng')],
    ['cabecera FITS: IMAGETYP = Light Frame', 'por el nombre', 'cabecera FITS: IMAGETYP = Flat Field', 'sin pistas: luz por defecto'],
    'revisión: motivo de cada tipo');
  await pagina.click('#revision-lista li:has-text("IMG_9999.dng") button[data-valor="biases"]');
  igualTexto([await motivo('IMG_9999.dng'), await pagina.textContent('#revision-resumen strong')],
    ['elegido a mano', '50 fotos · 5 MB: 20 luz · 10 oscuras · 15 planas · 5 bias'], 'revisión: cambiar el tipo a mano');
  await pagina.setInputFiles('#importar', FOTOS_IMPORTAR.slice(20, 30));
  await pagina.waitForTimeout(100);
  comprobar(await pagina.$$eval('#revision-lista li', (l) => l.length) === 50, 'revisión: elegir otra vez las mismas no las duplica');
  comprobar(await pagina.textContent('#importar-ya') === 'Importar 50 fotos', 'revisión: el botón dice cuántas');
  await capturar(pagina, `${pref}-importar-revision`, tema);

  // copiar con freno en la foto 23 (para ver el progreso y cancelar a mitad)
  await pagina.evaluate(() => {
    const cerrar = FileSystemWritableFileStream.prototype.close;
    let n = 0;
    FileSystemWritableFileStream.prototype.close = async function () {
      // cierres: 1-20 las luces, 21 proyecto.json, 22-23 dos oscuras; se frena la tercera
      if (++n === 24) await new Promise((r) => { window.soltarFreno = r; });
      return cerrar.call(this);
    };
  });
  await pagina.click('#importar-ya');
  await pagina.waitForFunction(() => typeof window.soltarFreno === 'function');
  comprobar((await pagina.textContent('#texto-importar')).startsWith('Copiando a «Pléyades»: 22 de 50'), 'importar: progreso por foto');
  comprobar(await pagina.isDisabled('#importar'), 'importar: mientras copia no se pueden elegir más');
  await capturar(pagina, `${pref}-importando`, tema);
  await pagina.click('#importar-cancelar');
  await pagina.evaluate(() => window.soltarFreno());
  await pagina.waitForSelector('#importar-resultado:not([hidden])');
  igualTexto(await pagina.textContent('#importar-resultado'), 'Importación cancelada: se copiaron 23 de 50.', 'importar: cancelar a mitad');
  await pagina.waitForFunction(() => document.querySelector('#proyecto-tipos li strong')?.textContent === '20');
  igualTexto(await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent)),
    ['20 luz', '3 oscuras', '0 planas', '0 bias'], 'importar: lo copiado antes de cancelar se queda');

  // otra vez las 50: las 23 que ya están se saltan
  await pagina.reload();  // quita el freno
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await revisar(pagina);
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#importar-resultado:not([hidden])');
  igualTexto(await pagina.textContent('#importar-resultado'),
    'Importadas 27 fotos (7 oscuras · 15 planas · 5 bias). 23 ya estaban y se saltaron.', 'importar: completa, sin duplicar');
  await pagina.waitForFunction(() => document.querySelector('#proyecto-tipos li:last-child strong')?.textContent === '5');
  igualTexto(await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent)),
    ['20 luz', '10 oscuras', '15 planas', '5 bias'], 'importar: 50 fotos en el proyecto');
  comprobar(await pagina.isHidden('#revision'), 'importar: la revisión se vacía');
  await capturar(pagina, `${pref}-proyecto-importado`, tema);

  // en el OPFS, cada foto en su carpeta y entera
  const disco = await pagina.evaluate(async () => {
    const raiz = await (await navigator.storage.getDirectory()).getDirectoryHandle('proyectos');
    for await (const [, p] of raiz.entries()) {
      const ficha = JSON.parse(await (await (await p.getFileHandle('proyecto.json')).getFile()).text());
      if (ficha.nombre !== 'Pléyades') continue;
      const r = {};
      for (const t of ['lights', 'darks', 'flats', 'biases']) {
        r[t] = [];
        for await (const [n, f] of (await p.getDirectoryHandle(t)).entries()) r[t].push(`${n}:${(await f.getFile()).size}`);
        r[t].sort();
      }
      return r;
    }
  });
  comprobar(disco.lights.length === 20 && disco.darks.length === 10 && disco.flats.length === 15 && disco.biases.length === 5 &&
    Object.values(disco).flat().every((x) => x.endsWith(':100000')) &&
    disco.biases.includes('IMG_9999.dng:100000') && disco.flats[0] === 'IMG_101.fits:100000',
  'importar: en el OPFS, 50 fotos de 100 000 bytes en su carpeta');

  // la lista de proyectos lo refleja y un proyecto que no existe se explica
  await pagina.click('.volver');
  await pagina.waitForSelector('.vista[data-vista="proyectos"]:not([hidden])');
  // (con la fecha fija de la prueba los modificados empatan y la lista va por nombre)
  await pagina.waitForSelector('.proyecto:has-text("Pléyades") .recuento');
  igualTexto(await pagina.textContent('.proyecto:has-text("Pléyades") .recuento'), '20 luz · 10 oscuras · 15 planas · 5 bias', 'lista: recuento tras importar');
  await pagina.goto(`${url}#/proyecto/p-no-existe`);
  await pagina.waitForSelector('#aviso-proyecto:not([hidden])');
  comprobar(await pagina.textContent('#proyecto-nombre') === 'Proyecto no encontrado' &&
    await pagina.isHidden('#t-importar'), 'proyecto inexistente: se dice y no se puede importar');
}

// Miniaturas (E5): un proyecto con fotos de verdad hechas en la página (FITS con estrellas,
// JPEG, DNG con vista previa JPEG, DNG con miniatura RGB y un CR3 sin vista previa).
async function sembrarFotos(pagina) {
  return pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const { fitsImagen, dngConPrevia } = await import('../pruebas/ficheros-prueba.js');
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
    // campo de estrellas: fondo con ruido, estrellas gaussianas y una nebulosa suave
    const campo = (w, h, n, fondo, nebulosa) => {
      const estrellas = Array.from({ length: n }, () => [azar() * w, azar() * h, 2000 + azar() ** 3 * 50000, 0.7 + azar() * 1.2]);
      const ruido = Array.from({ length: w * h }, () => (azar() - 0.5) * 300);
      return (x, y, k = 0) => {
        let v = fondo + ruido[y * w + x] + (nebulosa ? nebulosa * Math.exp(-((x - w * 0.6) ** 2 + (y - h * 0.4) ** 2) / (w * w * 0.03)) * [1, 0.45, 0.6][k] : 0);
        for (const [ex, ey, b, s] of estrellas) {
          const d = (x - ex) ** 2 + (y - ey) ** 2;
          if (d < 40) v += b * Math.exp(-d / (2 * s * s));
        }
        return v;
      };
    };
    const lienzoJpeg = async (w, h, pintar) => {
      const c = new OffscreenCanvas(w, h);
      pintar(c.getContext('2d'), w, h);
      return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    };
    const cielo = (ctx, w, h, tono) => {
      ctx.fillStyle = tono; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = `rgba(255,255,240,${0.3 + azar() * 0.7})`;
        ctx.beginPath(); ctx.arc(azar() * w, azar() * h, 0.4 + azar() ** 4 * 3, 0, 7); ctx.fill();
      }
    };
    const fotos = { lights: [], darks: [] };
    for (let i = 0; i < 4; i++)
      fotos.lights.push(fitsImagen(`NGC7000_${String(i + 1).padStart(3, '0')}.fits`,
        { w: 120, h: 80, valor: campo(120, 80, 45, 3000 + i * 150, 4000) }));
    fotos.lights.push(fitsImagen('NGC7000_color.fits', { w: 120, h: 80, canales: 3, bitpix: -32,
      valor: ((f) => (x, y, k) => f(x, y, k) / 65535)(campo(120, 80, 40, 2500, 9000)) }));
    fotos.lights.push(new File([await lienzoJpeg(300, 200, (c, w, h) => cielo(c, w, h, '#0a1030'))], 'galaxia_movil.jpg'));
    const previa = new Uint8Array(await (await lienzoJpeg(320, 240, (c, w, h) => {
      cielo(c, w, h, '#101828');
      c.fillStyle = 'rgba(200,80,120,0.35)'; c.beginPath(); c.ellipse(170, 110, 90, 50, 0.4, 0, 7); c.fill();
    })).arrayBuffer());
    fotos.lights.push(dngConPrevia('S24_0001.dng', { jpeg: previa }));
    const rgb = new Uint8Array(96 * 64 * 3);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) {
      const i = (y * 96 + x) * 3, v = azar() < 0.02 ? 255 : 20 + (y >> 1);
      rgb.set([v, v, Math.min(255, v + 25)], i);
    }
    fotos.lights.push(dngConPrevia('S24_0002.dng', { rgb: { ancho: 96, alto: 64, datos: rgb }, orientacion: 6 }));
    fotos.lights.push(new File([new Uint8Array(4000)], 'EOS_0042.cr3'));
    // dos «oscuras» que en realidad son planas (se pasan de tipo en la prueba)
    for (let i = 0; i < 2; i++)
      fotos.darks.push(fitsImagen(`toma_plana_${i + 1}.fits`, { w: 120, h: 80,
        valor: (x, y) => 30000 - ((x - 60) ** 2 + (y - 40) ** 2) * 2 + (azar() - 0.5) * 400 }));
    fotos.darks.push(fitsImagen('dark_001.fits', { w: 120, h: 80, valor: () => 1000 + (azar() < 0.01 ? 20000 : azar() * 200) }));
    const a = await AlmacenOpfs.abrir();
    const repo = new Proyectos(a, { reloj: () => new Date('2026-12-15T21:30:00+01:00') });
    const p = await repo.crear('Nebulosa del Velo');
    await repo.añadirTomas(p.id, 'lights', fotos.lights);
    await repo.añadirTomas(p.id, 'darks', fotos.darks);
    return p.id;
  });
}

const tarjetasTomas = (pagina) => pagina.$$eval('#grupos-tomas .miniatura', (l) => l.map((b) => `${b.dataset.tipo}/${b.dataset.nombre}:${b.dataset.estado}`));

async function flujoMiniaturas(pagina, pref, tema) {
  const id = await sembrarFotos(pagina);
  await pagina.goto(`${url}#/proyecto/${id}`);
  await pagina.waitForFunction((id) => document.querySelector(`#grupos-tomas .miniatura[data-clave^="${id}/"]`), id);
  igualTexto(await pagina.$$eval('#grupos-tomas summary', (l) => l.map((x) => x.textContent)),
    ['Luz9 · 255,8 kB', 'Oscuras3 · 69,1 kB'], 'tomas: un grupo por tipo con cuántas y cuánto ocupan');
  // se calculan al verse: con la ventana a la altura de la página se ven todas
  const ventana = pagina.viewportSize();
  await pagina.setViewportSize({ width: ventana.width, height: await pagina.evaluate(() => document.documentElement.scrollHeight) });
  await pagina.waitForFunction(() => !document.querySelector('#grupos-tomas .miniatura[data-estado="pendiente"]'), null, { timeout: 20000 });
  await pagina.setViewportSize(ventana);
  igualTexto((await tarjetasTomas(pagina)).filter((x) => !x.endsWith(':lista')), ['lights/EOS_0042.cr3:sin-vista'],
    'miniaturas: todas salvo el CR3 (sin vista previa) se dibujan');
  // que no estén negras: brillo medio de cada lienzo
  const brillo = await pagina.$$eval('#grupos-tomas .miniatura[data-estado="lista"] canvas', (l) => l.map((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let s = 0, max = 0;
    for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2]; max = Math.max(max, d[i], d[i + 1], d[i + 2]); }
    return [Math.round(s / (d.length / 4) / 3), max];
  }));
  comprobar(brillo.length === 11 && brillo.every(([m, max]) => m > 5 && max > 150),
    `miniaturas: con contenido (brillo medio y máximo ${JSON.stringify(brillo)})`);
  igualTexto(await pagina.$$eval('#grupos-tomas .formato', (l) => l.map((x) => x.textContent)),
    ['CR3', 'JPG', 'FITS', 'FITS', 'FITS', 'FITS', 'FITS', 'DNG', 'DNG', 'FITS', 'FITS', 'FITS'], 'miniaturas: formato de cada toma');
  await capturar(pagina, `${pref}-proyecto-tomas`, tema);

  // elegir: las dos «oscuras» que son planas
  await pagina.click('.miniatura[data-nombre="toma_plana_1.fits"]');
  await pagina.click('.miniatura[data-nombre="toma_plana_2.fits"]');
  igualTexto([await pagina.textContent('#sel-texto'), await pagina.$$eval('#sel-mover button', (l) => l.map((b) => `${b.textContent}${b.disabled ? '×' : ''}`))],
    ['2 tomas elegidas', ['luz', 'oscura×', 'plana', 'bias']], 'elegir: barra con cuántas y a qué tipo pasarlas');
  await capturar(pagina, `${pref}-proyecto-seleccion`, tema);
  await pagina.click('#sel-mover button[data-valor="flats"]');
  await pagina.waitForSelector('#tomas-resultado:not([hidden])');
  comprobar(await pagina.isHidden('#barra-seleccion') && await pagina.$$eval('#grupos-tomas details', (l) => l.length) === 3,
    'pasar de tipo: la selección se vacía y aparece el grupo de planas');
  igualTexto([await pagina.textContent('#tomas-resultado'), await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent))],
    ['Pasadas 2 tomas a planas.', ['9 luz', '1 oscuras', '2 planas', '0 bias']], 'pasar de tipo: recuento al día');

  // quitar: elegir todas las de luz, desmarcar una, quitar con confirmación
  await pagina.click('#grupos-tomas details[data-tipo="lights"] [data-todas]');
  await pagina.click('.miniatura[data-nombre="NGC7000_001.fits"]');
  await pagina.click('#sel-ninguna');
  comprobar(await pagina.isHidden('#barra-seleccion'), 'elegir: «Ninguna» vacía la selección');
  await pagina.click('.miniatura[data-nombre="EOS_0042.cr3"]');
  await pagina.click('.miniatura[data-nombre="galaxia_movil.jpg"]');
  await pagina.click('#sel-quitar');
  await pagina.waitForSelector('#dialogo-quitar[open]');
  comprobar((await pagina.textContent('#dq-titulo')) === '¿Quitar 2 tomas del proyecto?', 'quitar: pide confirmación');
  await capturar(pagina, `${pref}-quitar-tomas`, tema);
  await pagina.click('#dialogo-quitar [data-cerrar]');
  comprobar(await pagina.isVisible('#barra-seleccion'), 'quitar: cancelar no quita nada y la selección sigue');
  await pagina.click('#sel-quitar');
  await pagina.click('#dq-aceptar');
  await pagina.waitForSelector('#dialogo-quitar:not([open])', { state: 'attached' });
  await pagina.waitForSelector('#tomas-resultado:not([hidden])');
  igualTexto(await pagina.textContent('#proyecto-tipos li strong'), '7', 'quitar: recuento al día');
  igualTexto(await pagina.textContent('#tomas-resultado'), 'Quitadas 2 tomas del proyecto.', 'quitar: se dice');
  const disco = await pagina.evaluate(async (id) => {
    const p = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('proyectos')).getDirectoryHandle(id);
    const r = {};
    for (const t of ['lights', 'darks', 'flats']) {
      r[t] = [];
      for await (const [n] of (await p.getDirectoryHandle(t)).entries()) r[t].push(n);
      r[t].sort();
    }
    return r;
  }, id);
  igualTexto(disco, { lights: ['NGC7000_001.fits', 'NGC7000_002.fits', 'NGC7000_003.fits', 'NGC7000_004.fits', 'NGC7000_color.fits', 'S24_0001.dng', 'S24_0002.dng'],
    darks: ['dark_001.fits'], flats: ['toma_plana_1.fits', 'toma_plana_2.fits'] }, 'quitar y pasar: así queda en el OPFS');
}

// Procesar un proyecto (E8): plan, error, en curso (y cancelar) y terminado, con el motor
// simulado. Comprueba que se ejecuta justo el script del generador (E6).
const estadosPasos = (pagina) => pagina.$$eval('#procesar-pasos li', (l) => l.map((x) => x.dataset.estado));
async function flujoProcesado(pagina, pref, tema) {
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades' &&
    document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  comprobar(await pagina.isVisible('#ir-procesar') && await pagina.getAttribute('#ir-procesar', 'aria-disabled') === 'false' &&
    await pagina.isHidden('#nota-procesar'), 'proyecto: botón Procesar con 20 luces');
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('procesar-nombre').textContent === 'Pléyades');
  const titulos = ['Preparar', 'Maestro de bias (5)', 'Maestro de planas (15)', 'Maestro de oscuras (10)', 'Convertir las luces (20)',
    'Calibrar las luces', 'Alinear por estrellas', 'Apilar 20 luces', 'Guardar el resultado', 'Vista previa'];
  igualTexto(await pagina.$$eval('#procesar-pasos .titulo-paso', (l) => l.map((x) => x.textContent)), titulos, 'procesar: el plan, con un paso por cada cosa que hará Siril');
  igualTexto([await pagina.textContent('#procesar-tomas'), await pagina.getAttribute('#procesar-camara [aria-pressed="true"]', 'data-valor'),
    await pagina.textContent('#procesar-motivo'), await pagina.getAttribute('.navegacion a[data-vista="proyectos"]', 'aria-current')],
  ['20 luz · 10 oscuras · 15 planas · 5 bias · 5 MB', 'mono', '— cabecera FITS sin BAYERPAT', 'page'], 'procesar: tomas y cámara deducida');
  // cambiar la cámara rehace el script
  await pagina.click('#procesar-camara [data-valor="color"]');
  comprobar((await pagina.textContent('#procesar-texto-script')).includes('-cfa -equalize_cfa -debayer') &&
    await pagina.textContent('#procesar-motivo') === '— elegida a mano', 'procesar: cambiar la cámara rehace el script');
  await pagina.click('#procesar-camara [data-valor="mono"]');
  await capturar(pagina, `${pref}-procesar-listo`, tema);
  const plan = await pagina.evaluate(async () => {
    const { generarScript } = await import('./script-siril.js');
    const id = location.hash.split('/').pop();
    return generarScript({ tomas: { lights: 20, darks: 10, flats: 15, biases: 5 }, camara: 'mono', carpeta: `/opfs/proyectos/${id}` }).comandos;
  });
  const VISTA = ['load resultado', 'autostretch', 'savejpg vista 90', 'close'];

  // error al alinear
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; SirilSimulado.fallarEn(/^register/); });
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-error:not([hidden])');
  igualTexto(await estadosPasos(pagina), [...Array(6).fill('hecha'), 'fallo', 'pendiente', 'pendiente', 'pendiente'], 'error: pasos hechos, el que falló y los pendientes');
  igualTexto([await pagina.textContent('#procesar-error-titulo'), await pagina.textContent('#procesar-error-detalle')],
    ['Falló el paso «Alinear por estrellas»: Siril no pudo ejecutar «register pp_light».',
      'Not enough stars detected in reference image (2 found, 10 required).\nRegistration aborted.'], 'error: qué paso falló y por qué');
  igualTexto(await pagina.evaluate(() => SirilSimulado.lineas), plan.slice(0, plan.indexOf('register pp_light') + 1), 'error: se ejecutó el script hasta el fallo');
  comprobar(await pagina.textContent('#procesar-empezar') === 'Procesar de nuevo' && !(await pagina.isDisabled('#procesar-empezar')) &&
    await pagina.isHidden('#procesar-cancelar') && await pagina.isHidden('#procesar-resultado'), 'error: se puede volver a procesar');
  await pagina.click('#procesar-registro summary');
  await capturar(pagina, `${pref}-procesar-error`, tema);

  // en curso: se frena al apilar las luces
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; window.frenado = SirilSimulado.pausarEn(/^stack r_pp_light/); });
  await pagina.click('#procesar-empezar');
  await pagina.evaluate(() => window.frenado);
  igualTexto([await estadosPasos(pagina), await pagina.textContent('#procesar-texto')],
    [[...Array(7).fill('hecha'), 'activa', 'pendiente', 'pendiente'], 'Paso 8 de 10: Apilar 20 luces · stack: imagen 8 de 20 · 74 %'], 'en curso: pasos y progreso');
  comprobar(await pagina.isVisible('#procesar-cancelar') && await pagina.isHidden('#procesar-empezar') &&
    await pagina.isDisabled('#procesar-camara [data-valor="color"]') && await pagina.isHidden('#procesar-error'), 'en curso: Cancelar y nada más');
  comprobar((await pagina.textContent('#procesar-lineas')).startsWith('(') && await pagina.$$eval('#procesar-log span', (l) => l.length) > 20,
    'en curso: el registro se llena');
  await capturar(pagina, `${pref}-procesar-en-curso`, tema);
  // mientras, la página de apilar espera, y al volver el procesado sigue ahí
  await pagina.click('.navegacion a[data-vista="apilar"]');
  comprobar(await pagina.isDisabled('#apilar') && (await pagina.textContent('#apilar-ocupado')).includes('procesando «Pléyades»') &&
    await pagina.textContent('#estado-motor') === 'Procesando…', 'en curso: la página de apilar espera al motor');
  await pagina.goBack();
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden])');
  igualTexto(await estadosPasos(pagina), [...Array(7).fill('hecha'), 'activa', 'pendiente', 'pendiente'], 'en curso: al volver sigue igual');
  await pagina.click('#procesar-cancelar');
  await pagina.waitForSelector('#procesar-estado:not([hidden])');
  igualTexto([await pagina.textContent('#procesar-estado'), (await estadosPasos(pagina))[7]],
    ['Procesado cancelado. Lo que ya estaba hecho se borra al volver a procesar.', 'cancelada'], 'cancelar a mitad');
  comprobar(!(await pagina.isDisabled('#procesar-empezar')) && await pagina.isHidden('#procesar-cancelar'), 'cancelar: el motor queda libre');

  // terminado
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-resultado:not([hidden])');
  await pagina.waitForFunction(() => document.getElementById('procesar-vista').complete && document.getElementById('procesar-vista').naturalWidth > 0);
  igualTexto([await estadosPasos(pagina), await pagina.textContent('#procesar-datos'), await pagina.textContent('#procesar-estado')],
    [Array(10).fill('hecha'), '1200×800 px · 20 de 20 luces alineadas · en 0 ms', 'Terminado en 0 ms.'], 'terminado: resultado y datos');
  igualTexto(await pagina.evaluate(() => SirilSimulado.lineas), [...plan, ...VISTA], 'terminado: se ejecutó el script entero y la vista previa');
  const bajada = pagina.waitForEvent('download');
  await pagina.click('#procesar-bajar');
  igualTexto((await bajada).suggestedFilename(), 'Pleyades.fit', 'terminado: descargar el FITS (nombre sin acentos)');
  igualTexto(await pagina.evaluate(async () => (await import('./vista-procesar.js')).nombreDescarga('M42: Orión/Trapecio ñ', 'fit')),
    'M42_ Orion_Trapecio n.fit', 'nombre de descarga seguro');
  await capturar(pagina, `${pref}-procesar-terminado`, tema);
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
      await flujoImportar(pagina, pref, tema);
      await flujoMiniaturas(pagina, pref, tema);
      await flujoProcesado(pagina, pref, tema);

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
