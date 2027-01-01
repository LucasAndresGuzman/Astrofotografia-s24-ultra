// capturas-web.mjs — capturas de referencia de la interfaz (E1), como Roborazzi en Android.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/capturas-web.sh): node tools/capturas-web.mjs URL SALIDA [REFERENCIAS]
//   Abre la interfaz con el motor simulado (web/pruebas/motor-simulado.js, por el mismo hueco
//   que el motor nativo de la app) y captura cada estado en móvil y escritorio, con el tema
//   oscuro y el rojo nocturno: SALIDA/<vista>-<tema>-<estado>.png. Recorre la página de
//   apilado (W10), los ajustes (E1) y los proyectos (E3: vacío, lista, crear con nombre
//   repetido, renombrar, borrar y recargar) e importar 50 fotos a un proyecto (E4:
//   clasificación, cambio a mano, cancelar a mitad, repetidas y archivos en OPFS), las
//   tomas (E5), el procesado (E8) y el visor (E9: pellizco, arrastre y doble toque con toques
//   de verdad en móvil; rueda, arrastre y doble clic en escritorio; botones y teclado),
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
  // tableta apaisada (H1): los mismos paneles que en el escritorio, con toques; solo en oscuro
  tableta: { viewport: { width: 1280, height: 800 }, isMobile: true, hasTouch: true, temas: ['oscuro'] },
};
// otros tamaños de ventana (H1), recorridos al final del escritorio oscuro: el diseño sigue al
// ancho de la ventana, que en DeX se cambia arrastrando
const TAMANOS = {
  dex: [1920, 1080], 'dex-ventana': [1000, 700], 'tableta-vertical': [800, 1280], 'movil-apaisado': [915, 412],
  // Plegables (H2). Z Fold: cerrado (pantalla exterior), abierto de pie y tumbado, y a medio
  // abrir: en libro (de pie, pliegue vertical) y en mesa (tumbado,
  // pliegue horizontal). Z Flip en mesa.
  // El tercer valor es el pliegue: [orientación, posición, ancho que tapa]
  'fold-cerrado': [344, 882], 'fold-abierto': [690, 829], 'fold-tumbado': [829, 690],
  'fold-libro': [690, 829, ['vertical', 345, 0]], 'fold-mesa': [829, 690, ['horizontal', 345, 0]],
  'flip-mesa': [412, 919, ['horizontal', 460, 0]],
  // bisagra que tapa 20 px (otros plegables): el hueco también se respeta
  'bisagra-libro': [820, 720, ['vertical', 400, 20]],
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

// Capturas del visor con imagen: Chromium reduce la imagen (miles de estrellas de 1 px) de forma
// algo distinta de una carga a otra, también con dos capturas seguidas iguales: una pasada de
// cada varias salía un 0,1 % distinta. Margen un poco mayor solo para ellas.
const IMAGEN = { tolerancia: 0.003 };

async function capturar(pagina, nombre, tema, { tolerancia = 0.001, entera = true, foto = null } = {}) {
  // sin animaciones ni cursor; espera a las fuentes para que el texto salga igual siempre
  await pagina.evaluate(() => document.fonts.ready);
  // página entera: se agranda la ventana hasta la altura de la página en vez de fullPage, que
  // dejaría la barra de navegación fija del móvil a media página
  const ventana = pagina.viewportSize();
  const alto = await pagina.evaluate(() => document.documentElement.scrollHeight);
  const agrandar = entera && alto > ventana.height;   // entera: false = lo que se ve en la ventana (H1)
  if (agrandar) await pagina.setViewportSize({ width: ventana.width, height: alto });
  // las miniaturas (E5) se dibujan al verse: esperar a las que ahora están a la vista
  await pagina.waitForFunction(() => ![...document.querySelectorAll('.vista:not([hidden]) .miniatura[data-estado="pendiente"]')].some((m) => m.getBoundingClientRect().top < innerHeight));
  // y a que la tarjeta de catálogos de Ajustes (G1b) haya mirado su estado
  await pagina.waitForFunction(() => !document.querySelector('.vista:not([hidden]) [data-mirando]'));
  const png = foto ? await foto() : await pagina.screenshot({ animations: 'disabled', caret: 'hide' });
  if (agrandar) await pagina.setViewportSize(ventana);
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
    else comprobar(a.distintos <= tolerancia, `${nombre}: igual que la referencia (${(a.distintos * 100).toFixed(3)} % distinto)`);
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
  // sin tomas, en pantallas anchas el panel grande es el de importar (H1)
  const [tarjetaProyecto, tarjetaImportar] = await pagina.evaluate(() => ['proyecto-tipos', 'seccion-importar'].map((x) => document.getElementById(x).closest('section').getBoundingClientRect().toJSON()));
  comprobar(pagina.viewportSize().width >= 840 ? tarjetaImportar.left > tarjetaProyecto.right && tarjetaImportar.width > tarjetaProyecto.width : tarjetaImportar.top > tarjetaProyecto.bottom,
    'proyecto sin tomas: importar en el panel grande (o debajo, en una columna)');
  await capturar(pagina, `${pref}-proyecto-vacio`, tema);

  // fotos de calibración (E18c): el botón decide el tipo aunque el nombre no dé pistas
  await pagina.click('#ir-calibracion');
  comprobar(await pagina.evaluate(() => { const r = document.getElementById('calibracion').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight && document.activeElement?.dataset.tipo === 'darks'; }),
    'calibración: el enlace de arriba lleva a los botones');
  await pagina.click('#calibracion summary');
  await pagina.mouse.move(0, 0);
  await capturar(pagina, `${pref}-calibracion`, tema);
  for (const [tipo, resumen] of [['darks', '1 oscura'], ['flats', '1 plana'], ['biases', '1 bias']]) {
    const [selector] = await Promise.all([pagina.waitForEvent('filechooser'), pagina.click(`#calibracion button[data-tipo="${tipo}"]`)]);
    await selector.setFiles([{ name: '20261231_2149522.dng', mimeType: 'image/x-adobe-dng', buffer: Buffer.alloc(100_000) }]);
    await pagina.waitForSelector('#revision-lista li');
    igualTexto([await pagina.getAttribute('#revision-lista li', 'data-tipo'), await pagina.textContent('#revision-lista .motivo'), selector.isMultiple()],
      [tipo, 'elegido a mano', true], `calibración: el botón importa como ${resumen}`);
    await pagina.click('#revision-descartar');
  }
  await pagina.click('#calibracion summary');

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
  await flujoCopia(pagina, pref, tema);
  await pagina.goto(`${url}#/proyecto/p-no-existe`);
  await pagina.waitForSelector('#aviso-proyecto:not([hidden])');
  comprobar(await pagina.textContent('#proyecto-nombre') === 'Proyecto no encontrado' &&
    await pagina.isHidden('#t-importar') && await pagina.isHidden('#guardar-copia'), 'proyecto inexistente: se dice y no se puede importar');
}

// Copia de un proyecto (E18d): guardar, motor ocupado, abrirla al lado del original, cancelar y
// archivos que no valen. El ZIP lo comprueban copia.prueba.js y tools/test-copia.sh.
async function flujoCopia(pagina, pref, tema) {
  const textos = () => pagina.$$eval('#dc-textos p', (l) => l.map((x) => x.textContent));
  const cerrado = () => pagina.waitForSelector('#dialogo-copia', { state: 'hidden' });
  const nProyectos = () => pagina.$$eval('.proyecto', (l) => l.length);
  const antes = await nProyectos();
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await pagina.click('#guardar-copia');
  await pagina.waitForSelector('#dc-aceptar:not([hidden])');
  comprobar((await textos())[0] === 'Un archivo con las fotos, el resultado y las ediciones de «Pléyades»: 5 MB.', 'copia: dice qué lleva y cuánto ocupa');
  await capturar(pagina, `${pref}-copia-guardar`, tema, { entera: false });
  // con el motor ocupado no se guarda: los archivos podrían estar cambiando
  await pagina.evaluate(async () => { const m = await import('./motor-compartido.js'); window.otro = { nombre: 'una prueba' }; m.ocupar(window.otro); });
  await pagina.click('#dc-aceptar');
  igualTexto(await pagina.textContent('#dc-error'), 'El motor está ocupado: una prueba. Espera a que termine.', 'copia: espera al motor');
  await pagina.evaluate(async () => (await import('./motor-compartido.js')).soltar(window.otro));
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#dc-aceptar')]);
  igualTexto(descarga.suggestedFilename(), 'Pleyades - ASTRO 2026-12-14.zip', 'copia: nombre del archivo');
  const zip = { name: descarga.suggestedFilename(), mimeType: 'application/zip', buffer: fs.readFileSync(await descarga.path()) };
  comprobar(zip.buffer.length > 5_000_000, 'copia: descargada entera');
  await capturar(pagina, `${pref}-copia-lista`, tema, { entera: false });
  comprobar(await pagina.evaluate(async () => (await import('./motor-compartido.js')).ocupadoPor() === null), 'copia: el motor queda libre');
  await pagina.click('#dc-cerrar');
  await cerrado();

  await pagina.click('.volver');
  await listaLista(pagina);
  // algo que no es una copia, y una copia cortada
  const abrir = (f) => pagina.setInputFiles('#archivo-copia', f);
  const error = async () => { await pagina.waitForSelector('#dc-error:not([hidden])'); return pagina.textContent('#dc-error'); };
  await abrir({ ...zip, buffer: Buffer.from('no es un zip') });
  igualTexto(await error(), 'Este archivo no es una copia de un proyecto de ASTRO.', 'copia: otro archivo');
  await pagina.click('#dc-cerrar');
  await cerrado();
  await abrir({ ...zip, buffer: zip.buffer.subarray(0, 3_000_000) });
  igualTexto(await error(), 'La copia está dañada o incompleta. Vuelve a copiarla o a descargarla.', 'copia: cortada');
  await capturar(pagina, `${pref}-copia-danada`, tema);
  await pagina.keyboard.press('Escape');
  await cerrado();
  // abrirla con el original todavía ahí: otro nombre; primero se cancela, después se abre
  await abrir(zip);
  await pagina.waitForSelector('#dc-aceptar:not([hidden])');
  igualTexto([(await textos())[0], (await textos())[2]],
    ['«Pléyades»: 50 fotos, 5 MB.', 'Ya hay un proyecto con ese nombre: este se llamará «Pléyades (copia)». El otro no se toca.'], 'copia: qué lleva y con qué nombre queda');
  await capturar(pagina, `${pref}-copia-abrir`, tema);
  await pagina.keyboard.press('Escape');
  await cerrado();
  comprobar(await nProyectos() === antes, 'copia: cancelar no crea nada');
  await abrir(zip);
  await pagina.waitForSelector('#dc-aceptar:not([hidden])');
  await pagina.click('#dc-aceptar');
  await pagina.waitForSelector('#copia-resultado:not([hidden])');
  igualTexto([await pagina.textContent('#copia-resultado'), await pagina.textContent('.proyecto:has-text("Pléyades (copia)") .recuento'), await nProyectos()],
    ['Copia abierta: «Pléyades (copia)» ya está en la lista.', '20 luz · 10 oscuras · 15 planas · 5 bias', antes + 1], 'copia: abierta, con sus 50 fotos');
  await pagina.click('.proyecto:has-text("Pléyades (copia)") [data-accion="borrar"]');
  await pagina.click('#db-aceptar');
  await pagina.waitForFunction((n) => document.querySelectorAll('.proyecto').length === n, antes);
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
  // opciones de apilado (E18a): cambian el plan, se guardan en el proyecto y se pueden quitar
  const claves = () => pagina.$eval('#procesar-texto-script', (p) => p.textContent.split('\n').filter((l) => /^(register|seqapplyreg|stack r?_?pp_light)/.test(l)));
  const resumen = () => pagina.textContent('#apilado-resumen');
  const normales = await claves();
  comprobar(await resumen() === '' && await pagina.isHidden('#apilado-restablecer'), 'apilado: por defecto, sin nada que restablecer');
  await pagina.click('#procesar-apilado summary');
  await pagina.click('#apilado-usar [data-valor="75"]');
  await pagina.click('#apilado-bordes [data-valor="recortar"]');
  igualTexto([await claves(), await resumen(), await pagina.textContent('#apilado-usar-nota'), await pagina.$eval('#apilado-rechazo', (s) => s.selectedOptions[0].textContent)],
    [['register pp_light -2pass', 'seqapplyreg pp_light -framing=min -filter-wfwhm=75%', 'stack r_pp_light rej w 3 3 -norm=addscale -output_norm -32b -out=../resultado'],
      '— el 75 % mejor · bordes recortados', '— las 15 mejores de 20', 'Automático (sigma winsorizado)'], 'apilado: las 15 mejores y bordes recortados');
  await capturar(pagina, `${pref}-procesar-apilado`, tema);
  await pagina.reload();
  await pagina.waitForSelector('#procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('apilado-resumen').textContent.includes('75 %'));
  await pagina.click('#procesar-apilado summary');
  await pagina.click('#apilado-estrellas [data-valor="trazas"]');
  igualTexto([await claves(), await resumen(), await pagina.isHidden('#apilado-fijas'), await pagina.isHidden('#procesar-avisos')],
    [['stack pp_light max -32b -out=../resultado'], '— trazas de estrellas', true, true], 'apilado: guardado al recargar; trazas, sin alinear');
  await pagina.click('#apilado-restablecer');
  igualTexto([await claves(), await resumen()], [normales, ''], 'apilado: volver a lo normal');
  await pagina.click('#procesar-apilado summary');
  await pagina.waitForSelector('#procesar-empezar:not([disabled])');
  await pagina.evaluate(() => document.activeElement?.blur());
  const plan = await pagina.evaluate(async () => {
    const { generarScript } = await import('./script-siril.js');
    const { leerAjustes, opcionesScript } = await import('./ajustes.js');
    const id = location.hash.split('/').pop();
    // ajustes por defecto (E13) con los 8 hilos del motor simulado
    return generarScript({ tomas: { lights: 20, darks: 10, flats: 15, biases: 5 }, camara: 'mono', carpeta: `/opfs/proyectos/${id}`,
      ...opcionesScript(leerAjustes(), 8) }).comandos;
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
    await pagina.isDisabled('#procesar-camara [data-valor="color"]') && await pagina.isDisabled('#apilado-usar [data-valor="75"]') && await pagina.isHidden('#procesar-error'), 'en curso: Cancelar y nada más');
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
  // al volver a la página, el botón espera a tener el plan de este proyecto (E18c)
  const libre = await pagina.waitForFunction(() => !document.getElementById('procesar-empezar').disabled, null, { timeout: 5000 }).then(() => true, () => false);
  comprobar(libre && await pagina.isHidden('#procesar-cancelar'), 'cancelar: el motor queda libre');
  // cancelar cuando el apilado de las luces ya acababa (Siril responde ok): tampoco se sigue
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; SirilSimulado.cancelarTarde(); window.frenado = SirilSimulado.pausarEn(/^stack r_pp_light/); });
  await pagina.click('#procesar-empezar');
  await pagina.evaluate(() => window.frenado);
  await pagina.click('#procesar-cancelar');
  await pagina.waitForSelector('#procesar-empezar:not([hidden]):not([disabled])');
  igualTexto([await estadosPasos(pagina), await pagina.isHidden('#procesar-resultado')],
    [[...Array(7).fill('hecha'), 'cancelada', 'pendiente', 'pendiente'], true], 'cancelar justo al acabar un paso también para');

  // qué fotos se quedaron fuera (E18b): una con nubes y, con el 75 %, las peores del resto
  await pagina.click('#procesar-apilado summary');
  await pagina.click('#apilado-usar [data-valor="75"]');
  await pagina.click('#procesar-apilado summary');
  await pagina.evaluate(() => SirilSimulado.nubes([3]));
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-resultado:not([hidden])');
  await pagina.waitForFunction(() => document.getElementById('procesar-vista').complete && document.getElementById('procesar-vista').naturalWidth > 0);
  await pagina.click('#procesar-fuera summary');
  const luces = await pagina.evaluate(async () => {
    let d = await navigator.storage.getDirectory();
    for (const p of ['proyectos', location.hash.split('/').pop(), 'lights']) d = await d.getDirectoryHandle(p);
    const n = [];
    for await (const x of d.keys()) n.push(x);
    return n.sort();
  });
  igualTexto([await pagina.textContent('#procesar-datos'), await pagina.textContent('#procesar-fuera-titulo'), await pagina.$$eval('#procesar-fuera-lista li', (l) => l.map((x) => x.textContent))],
    ['1200×800 px · 19 de 20 luces alineadas · 14 apiladas · en 0 ms', '6 fotos se quedaron fuera', [luces[2], ...luces.slice(15).reverse()]], 'fuera: cuáles y por qué');
  await capturar(pagina, `${pref}-procesar-fuera`, tema);
  await pagina.evaluate(() => SirilSimulado.nubes([]));
  await pagina.click('#procesar-apilado summary');
  await pagina.click('#apilado-restablecer');
  await pagina.click('#procesar-apilado summary');

  // terminado
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-resultado:not([hidden])');
  await pagina.waitForFunction(() => document.getElementById('procesar-vista').complete && document.getElementById('procesar-vista').naturalWidth > 0);
  igualTexto([await estadosPasos(pagina), await pagina.textContent('#procesar-datos'), await pagina.textContent('#procesar-estado')],
    [Array(10).fill('hecha'), '1200×800 px · 20 de 20 luces alineadas · en 0 ms', 'Terminado en 0 ms.'], 'terminado: resultado y datos');
  comprobar(await pagina.isHidden('#procesar-fuera'), 'terminado: con todas dentro, no se habla de fotos fuera');
  igualTexto(await pagina.evaluate(() => SirilSimulado.lineas), [...plan, ...VISTA], 'terminado: se ejecutó el script entero y la vista previa');
  const bajada = pagina.waitForEvent('download');
  await pagina.click('#procesar-bajar');
  igualTexto((await bajada).suggestedFilename(), 'Pleyades.fit', 'terminado: descargar el FITS (nombre sin acentos)');
  igualTexto(await pagina.evaluate(async () => (await import('./vista-procesar.js')).nombreDescarga('M42: Orión/Trapecio ñ', 'fit')),
    'M42_ Orion_Trapecio n.fit', 'nombre de descarga seguro');
  await capturar(pagina, `${pref}-procesar-terminado`, tema);
}

// ── Estados vacíos y de error (E15) ─────────────────────────────────────────
// Lo que no sale en los otros flujos: proyecto que no existe, proyecto sin tomas en procesar,
// editar y exportar; fallos explicados al editar, exportar e importar; el motor que se cae,
// el que no arranca y el navegador sin OPFS. Va al final: deja el motor caído y la página
// recargada.
async function flujoEstados(pagina, pref, tema) {
  const ir = async (hash, vista) => {
    await pagina.goto(`${url}${hash}`);
    await pagina.waitForSelector(`.vista[data-vista="${vista}"]:not([hidden])`);
  };
  const ids = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const repo = new Proyectos(await AlmacenOpfs.abrir(), { reloj: () => new Date('2026-12-14T21:00:00+01:00') });
    const lista = await repo.listar();
    const vacio = lista.find((p) => p.nombre === 'Sin tomas') ?? await repo.crear('Sin tomas');   // flujoIngles ya lo crea
    return { ple: lista.find((p) => p.nombre === 'Pléyades').id, vacio: vacio.id };
  });

  // proyecto que no existe (enlace viejo o borrado en otra pestaña)
  await ir('#/proyecto/p-no-existe', 'proyecto');
  await pagina.waitForSelector('#aviso-proyecto:not([hidden])');
  igualTexto(await pagina.textContent('#aviso-proyecto'), 'Ese proyecto ya no existe. Vuelve a la lista de proyectos.', 'estados: proyecto que no existe');
  await capturar(pagina, `${pref}-proyecto-no-existe`, tema);

  // un proyecto sin tomas: procesar no puede, editar y exportar no tienen resultado
  await ir(`#/procesar/${ids.vacio}`, 'procesar');
  await pagina.waitForSelector('#procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('procesar-nombre').textContent === 'Sin tomas' &&
    document.getElementById('procesar-avisos').textContent.includes('Hacen falta'));
  comprobar(await pagina.isDisabled('#procesar-empezar') &&
    (await pagina.textContent('#procesar-avisos')).includes('Hacen falta al menos 2 tomas de luz'), 'estados: procesar sin luces lo explica');
  await capturar(pagina, `${pref}-procesar-sin-luces`, tema);
  for (const v of ['editar', 'exportar']) {
    await ir(`#/${v}/${ids.vacio}`, v);
    await pagina.waitForSelector(`#${v}-vacio:not([hidden])`);
    comprobar(await pagina.isVisible(`#${v}-ir-procesar`), `estados: ${v} sin resultado lleva a procesar`);
    await capturar(pagina, `${pref}-${v}-sin-resultado`, tema);
  }

  // fotos JPEG con calibración: se avisa de que corrige poco; sin calibración, no (E18c)
  const conJpeg = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const repo = new Proyectos(await AlmacenOpfs.abrir());
    const foto = (n) => new File([new Uint8Array(1000)], n);
    const r = [];
    for (const oscuras of [[foto('dark_1.jpg'), foto('dark_2.jpg')], []]) {
      const p = await repo.crear(`JPEG ${r.length + 1}`);
      await repo.añadirTomas(p.id, 'lights', [foto('a.jpg'), foto('b.jpg'), foto('c.jpg')]);
      if (oscuras.length) await repo.añadirTomas(p.id, 'darks', oscuras);
      r.push(p.id);
    }
    return r;
  });
  const avisosDe = [];
  for (const i of conJpeg) {
    await ir(`#/procesar/${i}`, 'procesar');
    // en cuanto se puede pulsar Procesar, el plan es el de este proyecto y no el del anterior
    await pagina.waitForFunction(() => document.getElementById('procesar-empezar').disabled === false);
    avisosDe.push([(await pagina.textContent('#procesar-avisos')).includes('Las fotos son JPEG'),
      (await pagina.textContent('#procesar-texto-script')).includes(`cd /opfs/proyectos/${i}\n`)]);
    await ir(`#/proyecto/${ids.vacio}`, 'proyecto');
  }
  igualTexto(avisosDe, [[true, true], [false, true]], 'estados: aviso de calibrar fotos JPEG, solo si hay calibración, y cada proyecto con su plan');
  // un proyecto que se abrió vacío deduce la cámara al llegar las fotos
  const camaras = [];
  const despues = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await new Proyectos(await AlmacenOpfs.abrir()).crear('Fotos después')).id;
  });
  for (const conFotos of [false, true]) {
    if (conFotos) await pagina.evaluate(async (i) => {
      const { Proyectos } = await import('./proyectos.js');
      const { AlmacenOpfs } = await import('./almacen.js');
      await new Proyectos(await AlmacenOpfs.abrir()).añadirTomas(i, 'lights', ['a.dng', 'b.dng'].map((n) => new File([new Uint8Array(1000)], n)));
    }, despues);
    await ir(`#/procesar/${despues}`, 'procesar');
    await pagina.waitForSelector('#procesar-pasos[data-listo="si"]', { state: 'attached' });
    camaras.push([await pagina.isEnabled('#procesar-empezar'), await pagina.getAttribute('#procesar-camara button[data-valor="color"]', 'aria-pressed')]);
    await ir(`#/proyecto/${ids.vacio}`, 'proyecto');
  }
  igualTexto(camaras[1], [true, 'true'], 'estados: la cámara se deduce al añadir las fotos después');
  comprobar(camaras[0][0] === false, 'estados: sin fotos no se puede procesar');
  await pagina.evaluate(async (lista) => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const repo = new Proyectos(await AlmacenOpfs.abrir());
    for (const i of lista) await repo.borrar(i);
  }, [...conJpeg, despues]);

  // importar sin espacio: el navegador rechaza la escritura (QuotaExceededError)
  await ir(`#/proyecto/${ids.vacio}`, 'proyecto');
  await pagina.waitForSelector('#proyecto-tipos[data-listo="si"] li', { state: 'attached' });
  await pagina.evaluate(() => {
    const w = FileSystemWritableFileStream.prototype.write;
    globalThis.__escribir = w;
    FileSystemWritableFileStream.prototype.write = () => Promise.reject(new DOMException('The quota has been exceeded.', 'QuotaExceededError'));
  });
  await pagina.setInputFiles('#importar', FOTOS_IMPORTAR.slice(0, 3));
  await pagina.waitForFunction(() => document.querySelectorAll('#revision-lista li').length === 3);
  await pagina.click('#importar-ya');
  await pagina.waitForSelector('#aviso-proyecto:not([hidden])');
  await pagina.evaluate(() => { FileSystemWritableFileStream.prototype.write = globalThis.__escribir; });
  comprobar((await pagina.textContent('#aviso-proyecto')).includes('No queda espacio en el disco del navegador.'), 'estados: importar sin espacio lo explica');
  igualTexto(await pagina.$$eval('#proyecto-tipos li strong', (l) => l.map((x) => x.textContent)), ['0', '0', '0', '0'],
    'estados: la copia fallida no deja tomas vacías en el proyecto');
  await capturar(pagina, `${pref}-importar-sin-espacio`, tema);

  // editar: Siril se queda sin memoria al calcular la vista previa
  await pagina.evaluate(() => SirilSimulado.fallarEn(/^(autostretch|asinh|ght|subsky|savejpg)/,
    ['subsky: not enough memory to do this operation (412 MiB required per image, 96 MiB considered available)']));
  await ir(`#/editar/${ids.ple}`, 'editar');
  await pagina.waitForSelector('#editar-error:not([hidden])');
  igualTexto(await pagina.textContent('#editar-error-ayuda'),
    'El motor se quedó sin memoria. En Ajustes, baja el límite de memoria del motor, o procesa a la mitad de resolución o en 16 bits. Cierra otras pestañas y apps.',
    'estados: editar sin memoria lo explica');
  await capturar(pagina, `${pref}-editar-error`, tema);

  // exportar: no se puede escribir el archivo (disco del navegador lleno)
  await ir(`#/exportar/${ids.ple}`, 'exportar');
  await pagina.waitForSelector('#exportar-cuerpo[data-listo="si"]', { state: 'attached' });
  await pagina.evaluate(() => SirilSimulado.fallarEn(/^savejpg/, ['savejpg: Error writing file exportar.jpg']));
  await pagina.click('#exportar-preparar');
  await pagina.waitForSelector('#exportar-error:not([hidden])');
  comprobar((await pagina.textContent('#exportar-error-ayuda')).startsWith('No se pudo escribir en el disco del navegador; seguramente no queda espacio.'),
    'estados: exportar sin espacio lo explica');
  await capturar(pagina, `${pref}-exportar-error`, tema);

  // el motor se cae (abort de wasm): el chip lo dice en todas las vistas y procesar lo explica
  await ir(`#/procesar/${ids.ple}`, 'procesar');
  await pagina.waitForSelector('#procesar-empezar:not([disabled])');
  await pagina.evaluate(() => SirilSimulado.caer('Aborted(Assertion failed)'));
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-error:not([hidden])');
  igualTexto([await pagina.textContent('#estado-motor'), await pagina.getAttribute('#estado-motor', 'data-estado'),
    (await pagina.textContent('#procesar-error-ayuda')).split('.')[0]],
  ['Motor detenido', 'error', 'El motor de Siril se detuvo de golpe'], 'estados: motor caído');
  await capturar(pagina, `${pref}-motor-detenido`, tema);

  // el motor no arranca
  await pagina.evaluate(() => sessionStorage.setItem('simulado-no-arranca', 'no se pudo compilar el módulo de WebAssembly'));
  await pagina.goto(`${url}#/apilar`);
  await pagina.reload();
  await pagina.waitForSelector('#estado-motor[data-estado="error"]');
  await pagina.waitForSelector('#aviso:not([hidden])');
  comprobar((await pagina.textContent('#aviso')).startsWith('No se pudo arrancar el motor de Siril'), 'estados: el motor no arranca');
  await capturar(pagina, `${pref}-motor-no-arranca`, tema);

  // sin OPFS (navegación privada en algunos navegadores): proyectos en memoria y aviso
  await pagina.evaluate(() => { sessionStorage.removeItem('simulado-no-arranca'); sessionStorage.setItem('simulado-sin-opfs', '1'); });
  await pagina.goto(`${url}#/proyectos`);
  await pagina.reload();
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  await listaLista(pagina);
  comprobar(await pagina.isVisible('#proyectos-memoria') && await pagina.isVisible('#proyectos-vacio'), 'estados: sin OPFS, proyectos en memoria y avisado');
  await capturar(pagina, `${pref}-proyectos-sin-disco`, tema);
  await pagina.evaluate(() => sessionStorage.removeItem('simulado-sin-opfs'));
}

// ── La interfaz en inglés (E15) ──────────────────────────────────────────────
// Con los proyectos que dejaron los flujos anteriores, se elige English en Ajustes (la página
// se recarga), se recorren las vistas y se vuelve a Automático. En cada una: ningún texto
// que esté en textos-en.js se queda en español, ni palabras sueltas en español a la vista.
async function flujoIngles(pagina, pref, tema) {
  await pagina.goto(`${url}#/proyectos`);
  await pagina.reload();   // sin las marcas de sessionStorage del último estado
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  const ids = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const repo = new Proyectos(await AlmacenOpfs.abrir(), { reloj: () => new Date('2026-12-14T21:00:00+01:00') });
    const lista = await repo.listar();
    const vacio = lista.find((p) => p.nombre === 'Sin tomas') ?? await repo.crear('Sin tomas');
    return { ple: lista.find((p) => p.nombre === 'Pléyades').id, vacio: vacio.id };
  });
  const enEspañol = () => pagina.evaluate(async () => {
    const { EN } = await import('./textos-en.js');
    const norm = (s) => s.replace(/\s+/g, ' ').trim();
    const fuera = (el) => !el || el.closest('[translate="no"], script, style, pre, code');
    const malos = new Set();
    const ingles = new Set(Object.values(EN));   // «bias» es español y también inglés
    const ver = (s, visible) => {
      const k = norm(s);
      if (k in EN && EN[k] !== k && !ingles.has(k)) malos.add(k);
      // palabras que no salen en inglés: lo que se escapa del diccionario (textos compuestos)
      else if (visible && /(^|[^\p{L}])(de|del|las|los|para|que|con|una|tomas?|luz|luces|proyectos?|ajustes|motor|vista previa)($|[^\p{L}])/iu.test(k)) malos.add(k);
    };
    const paseo = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = paseo.nextNode(); n; n = paseo.nextNode())
      if (!fuera(n.parentElement)) ver(n.nodeValue, n.parentElement.checkVisibility());
    for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]'))
      if (!fuera(el)) for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (el.hasAttribute(a)) ver(el.getAttribute(a), false);
    return [...malos];
  });
  const vista = async (hash, nombre, listo, opciones) => {
    await pagina.goto(`${url}${hash}`);
    await pagina.waitForSelector(`.vista[data-vista="${nombre}"]:not([hidden])`);
    if (listo) await listo();
    await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  };
  const revisar = async (captura, opciones) => {
    igualTexto(await enEspañol(), [], `inglés: ${captura} sin textos en español`);
    await capturar(pagina, `${pref}-en-${captura}`, tema, opciones);
  };
  const recargaCon = async (valor) => {
    await Promise.all([pagina.waitForEvent('load'), pagina.click(`input[name="idioma"][value="${valor}"]`)]);
    await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  };
  const navegacion = () => pagina.$$eval('.navegacion a span', (l) => l.map((x) => x.textContent));

  // elegir English en Ajustes recarga la página en inglés
  await vista('#/ajustes', 'ajustes');
  comprobar(await pagina.isChecked('input[name="idioma"][value="auto"]'), 'inglés: Ajustes empieza en Automático');
  await recargaCon('en');
  igualTexto([await pagina.evaluate(() => [document.documentElement.lang, localStorage.getItem('siril-idioma')]), await navegacion(),
    await pagina.isChecked('input[name="idioma"][value="en"]'), await pagina.textContent('#ajustes-resumen')],
  [['en', 'en'], ['Projects', 'Stack', 'Settings'], true, 'Next processing: 8 threads · 90 % of memory · full resolution · 32 bits.'],
  'inglés: English recarga la página en inglés');
  await pagina.waitForFunction(() => document.querySelector('[data-dato="hilos"]').textContent !== '—');
  await revisar('ajustes');
  await vista('#/acerca', 'acerca', () => pagina.waitForSelector('.licencia'));
  await revisar('acerca');

  await vista('#/proyectos', 'proyectos', () => listaLista(pagina));
  await revisar('proyectos');
  await vista(`#/proyecto/${ids.ple}`, 'proyecto', () => pagina.waitForFunction(() =>
    document.getElementById('proyecto-nombre').textContent === 'Pléyades' && document.querySelector('#grupos-tomas .miniatura')));
  igualTexto(await pagina.$$eval('#proyecto-tipos li', (l) => l.map((x) => x.textContent)), ['20 lights', '10 darks', '15 flats', '5 biases'],
    'inglés: recuento por tipo');
  await revisar('proyecto');
  await vista(`#/procesar/${ids.ple}`, 'procesar', async () => {
    await pagina.waitForSelector('#procesar-pasos[data-listo="si"]', { state: 'attached' });
    await pagina.waitForFunction(() => document.getElementById('procesar-nombre').textContent === 'Pléyades');
  });
  igualTexto((await pagina.$$eval('#procesar-pasos .titulo-paso', (l) => l.map((x) => x.textContent))).slice(0, 3),
    ['Prepare', 'Master bias (5)', 'Master flat (15)'], 'inglés: pasos del procesado');
  await revisar('procesar');
  await vista(`#/visor/${ids.ple}`, 'visor', () => pagina.waitForSelector('#visor-marco[data-listo="si"][data-etiquetas]:not([data-etiquetas="0"])', { state: 'attached' }));
  await revisar('visor', IMAGEN);
  await vista(`#/editar/${ids.ple}`, 'editar', async () => {
    await pagina.waitForSelector('#editar-cuerpo[data-listo="si"]', { state: 'attached' });
    await pagina.waitForFunction(() => document.getElementById('editar-previa').dataset.listo === 'si' &&
      document.getElementById('editar-calculando').hidden);
  });
  await revisar('editar', IMAGEN);
  await vista(`#/exportar/${ids.ple}`, 'exportar', () => pagina.waitForSelector('#exportar-cuerpo[data-listo="si"]', { state: 'attached' }));
  await revisar('exportar');
  await vista(`#/astrometria/${ids.ple}`, 'astrometria', () => pagina.waitForSelector('#astrometria-solucion:not([hidden])'));
  igualTexto(await pagina.$$eval('#astrometria-solucion dt', (l) => l.map((x) => x.textContent)),
    ['Centre', 'Scale', 'Field', 'North rotation', 'Starting from'], 'inglés: astrometría resuelta');
  comprobar((await pagina.textContent('#astrometria-solucion')).includes('M45 · Pleiades, 0.1° from the centre'), 'inglés: objeto con su nombre en inglés');
  await revisar('astrometria');
  await vista(`#/consola/${ids.ple}`, 'consola', () => pagina.waitForSelector('[data-vista="consola"][data-listo="si"]'));
  await pagina.fill('#consola-texto', 'load resultado\nsubskyy 1');
  await pagina.click('#consola-ejecutar');
  await pagina.fill('#consola-linea', 'subsky');
  comprobar(await pagina.textContent('#consola-problemas') === 'Line 2: “subskyy” is not a Siril command. Did you mean “subsky”?' &&
    (await pagina.textContent('#consola-ayuda-linea')).startsWith('Computes a synthetic background gradient'), 'inglés: la consola, con la ayuda de Siril');
  await revisar('consola');
  await pagina.evaluate(() => { for (const x of ['consola-texto', 'consola-linea']) document.getElementById(x).value = ''; localStorage.removeItem('siril-consola-borrador'); });
  await vista(`#/procesar/${ids.vacio}`, 'procesar', () => pagina.waitForFunction(() =>
    document.getElementById('procesar-nombre').textContent === 'Sin tomas' &&
    document.getElementById('procesar-avisos').textContent.includes('At least 2')));
  await revisar('procesar-sin-luces');
  // la vista previa ya calculada se guarda: recargar para que Editar la vuelva a pedir
  await pagina.reload();
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  await pagina.evaluate(() => SirilSimulado.fallarEn(/^(autostretch|asinh|ght|subsky|savejpg)/,
    ['subsky: not enough memory to do this operation (412 MiB required per image, 96 MiB considered available)']));
  await vista(`#/editar/${ids.ple}`, 'editar', () => pagina.waitForSelector('#editar-error:not([hidden])'));
  comprobar((await pagina.textContent('#editar-error-ayuda')).startsWith('The engine ran out of memory. In Settings, lower'),
    'inglés: la ayuda de los errores');
  await revisar('editar-error');
  await vista('#/apilar', 'apilar');
  await revisar('apilar');

  // Automático vuelve al idioma del navegador (aquí, español)
  await vista('#/ajustes', 'ajustes');
  await recargaCon('auto');
  igualTexto([await pagina.evaluate(() => [document.documentElement.lang, localStorage.getItem('siril-idioma')]), await navegacion()],
    [['es', null], ['Proyectos', 'Apilar', 'Ajustes']], 'inglés: Automático vuelve al idioma del navegador');
}

// ── Ajustes de procesado (E13) ───────────────────────────────────────────────
/** Acerca de (I2): se llega desde Ajustes y desde el pie; cada licencia se pide al desplegarla. */
async function flujoAcerca(pagina, pref, tema) {
  await pagina.click('.navegacion a[data-vista="ajustes"]');
  await pagina.click('#ajustes-acerca');
  const lista = () => pagina.waitForSelector('[data-vista="acerca"]:not([hidden]) .licencia');
  await lista();
  comprobar(await pagina.textContent('#titulo-vista') === 'acerca de' && await pagina.getAttribute('.navegacion a[data-vista="ajustes"]', 'aria-current') === 'page',
    'acerca de: se abre desde Ajustes');
  await capturar(pagina, `${pref}-acerca`, tema, { entera: false });
  // todas las licencias de la lista tienen su texto, y no es una página de error
  const [n, mal] = await pagina.evaluate(async () => {
    const ids = [...document.querySelectorAll('.licencia')].map((d) => d.dataset.id);
    const textos = await Promise.all(ids.map(async (id) => { const r = await fetch(`licencias/${id}.txt`); return r.ok ? r.text() : ''; }));
    return [ids.length, ids.filter((id, i) => textos[i].length < 100 || /<html/i.test(textos[i]))];
  });
  comprobar(n > 40 && !mal.length, `acerca de: ${n} componentes, todos con su licencia${mal.length ? `; sin texto: ${mal.join(', ')}` : ''}`);
  // sin conexión: lo dice, y al volver a desplegar la trae
  const zlib = '.licencia[data-id="zlib"]';
  await pagina.route('**/licencias/zlib.txt', (r) => r.abort());
  await pagina.click(`${zlib} summary`);
  await pagina.waitForFunction((x) => document.querySelector(`${x} .nota`).textContent.startsWith('No se pudo cargar'), zlib);
  await pagina.unroute('**/licencias/zlib.txt');
  errores = errores.filter((e) => !e.includes('net::ERR_FAILED'));   // el fallo de red es a propósito
  await pagina.click(`${zlib} summary`);
  await pagina.click(`${zlib} summary`);
  await pagina.waitForSelector(`${zlib} pre:not([hidden])`);
  comprobar((await pagina.textContent(`${zlib} pre`)).includes('Jean-loup Gailly') && await pagina.isHidden(`${zlib} .nota`), 'acerca de: el texto de una licencia, también tras un fallo de red');
  await pagina.evaluate((x) => { const e = document.querySelector(x); scrollTo(0, Math.round((e.getBoundingClientRect().top + scrollY - 100) / 16) * 16); }, zlib);
  await capturar(pagina, `${pref}-acerca-licencia`, tema, { entera: false });
  // directamente por su dirección, y desde el pie
  await pagina.reload();
  await lista();
  await pagina.goto(`${url}#/ajustes`);
  await pagina.click('.pie a[href="#/acerca"]');
  await lista();
  comprobar(true, 'acerca de: se abre por su dirección y desde el pie');
}

async function flujoAjustes(pagina, pref, tema) {
  await pagina.click('.navegacion a[data-vista="ajustes"]');
  await pagina.waitForSelector('.vista[data-vista="ajustes"]:not([hidden])');
  igualTexto([await pagina.textContent('#ajustes-hilos-valor'), await pagina.textContent('#ajustes-memoria-valor'),
    await pagina.textContent('#ajustes-resumen'), await pagina.isDisabled('#ajustes-defecto')],
  ['todos (8)', '90 %', 'Próximo procesado: 8 hilos · 90 % de memoria · resolución completa · 32 bits.', true], 'ajustes: por defecto');
  await pagina.fill('#ajustes-hilos', '3');
  await pagina.fill('#ajustes-memoria', '0.5');
  await pagina.click('#ajustes-escala [data-valor="0.5"]');
  await pagina.click('#ajustes-bits [data-valor="16"]');
  await pagina.uncheck('#ajustes-borrar');
  igualTexto([await pagina.textContent('#ajustes-hilos-valor'), await pagina.textContent('#ajustes-memoria-valor'),
    await pagina.textContent('#ajustes-resumen'), await pagina.isDisabled('#ajustes-defecto'),
    await pagina.evaluate(() => JSON.parse(localStorage.getItem('siril-ajustes')))],
  ['3', '50 %', 'Próximo procesado: 3 hilos · 50 % de memoria · resolución mitad · 16 bits · se guardan los intermedios.', false,
    { hilos: 3, memoria: 0.5, escala: 0.5, bits: 16, borrarIntermedios: false, limite: null }], 'ajustes: elegidos y guardados');
  // límite de memoria del motor (E14): automático con 8 GB → 2048 MB; elegir 1 GB se lo pone al motor
  igualTexto([await pagina.textContent('#ajustes-limite-texto'), await pagina.evaluate(() => [...new Set(SirilSimulado.limites)])],
    ['Ahora: 2048 MB (automático: 8 GB de RAM).', [2048]], 'ajustes: límite automático puesto al arrancar');
  await pagina.click('#ajustes-limite [data-valor="1024"]');
  await pagina.waitForFunction(() => SirilSimulado.limites.at(-1) === 1024);
  await pagina.waitForFunction(() => document.querySelector('#datos-motor [data-dato="limite"]').textContent === '1024 MB (elegido)');
  igualTexto(await pagina.textContent('#ajustes-limite-texto'), 'Ahora: 1024 MB (elegido).', 'ajustes: límite elegido, puesto al motor');
  await capturar(pagina, `${pref}-ajustes-procesado`, tema);

  // procesar Pléyades con ellos: el plan los lleva y el motor los recibe primero
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForFunction(() => document.getElementById('ir-procesar').href.endsWith(location.hash.split('/').pop()));
  await pagina.click('#ir-procesar');
  await pagina.waitForSelector('.vista[data-vista="procesar"]:not([hidden]) #procesar-pasos[data-listo="si"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('procesar-ajustes').textContent.startsWith('3 hilos'));
  igualTexto([await pagina.textContent('#procesar-ajustes'),
    await pagina.$$eval('#procesar-pasos .titulo-paso', (l) => l.map((x) => x.textContent)).then((t) => t.slice(5, 8))],
  ['3 hilos · 50 % de memoria · resolución mitad · 16 bits · se guardan los intermedios',
    ['Calibrar las luces', 'Reducir a la mitad de resolución', 'Alinear por estrellas']], 'procesar: con los ajustes, un paso más');
  await capturar(pagina, `${pref}-procesar-ajustes`, tema);
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.click('#procesar-empezar');
  await pagina.waitForSelector('#procesar-resultado:not([hidden])');
  const lineas = await pagina.evaluate(() => SirilSimulado.lineas);
  igualTexto([lineas.slice(0, 3), lineas.filter((l) => /^(seqresample|register|stack r_)/.test(l))],
    [['setcpu 3', 'setmem 0.5', 'set16bits'], ['seqresample pp_light -scale=0.5 -interp=area -prefix=res_', 'register res_pp_light',
      'stack r_res_pp_light rej w 3 3 -norm=addscale -output_norm -out=../resultado']], 'procesar: el motor recibe los ajustes');
  // la vista de Ajustes vuelve a los valores por defecto
  await pagina.click('.navegacion a[data-vista="ajustes"]');
  await pagina.waitForSelector('.vista[data-vista="ajustes"]:not([hidden])');
  await pagina.click('#ajustes-defecto');
  igualTexto([await pagina.textContent('#ajustes-resumen'), await pagina.isChecked('#ajustes-borrar')],
    ['Próximo procesado: 8 hilos · 90 % de memoria · resolución completa · 32 bits.', true], 'ajustes: valores por defecto');
  await flujoVelocidad(pagina, pref, tema);
  // datos para un informe (E16): al portapapeles o, sin permiso, a la vista
  await pagina.click('#copiar-informe');
  await pagina.waitForSelector('#informe-estado:not([hidden])');
  const informe = await pagina.isVisible('#informe-texto') ? await pagina.textContent('#informe-texto')
    : await pagina.evaluate(() => navigator.clipboard.readText());
  const filas = informe.split('\n');
  comprobar(filas[0] === 'ASTRO · informe' && filas.some((l) => l.startsWith('Siril: ') && l.includes('1.5.0-simulado · motor: simulado')) &&
    filas.some((l) => l.startsWith('Ajustes: 6 hilos · 90 % de memoria')) &&
    filas.some((l) => l.startsWith('Velocidad: ') && l.endsWith('· recomendado 6 de 8')) && filas.some((l) => l.startsWith('Último fallo')) &&
    !/Pléyades|M42_/.test(informe), `ajustes: datos para un informe (${filas.length} líneas, sin nombres de proyectos ni de fotos)`);
  // como al principio, para lo que sigue
  await pagina.evaluate(() => localStorage.removeItem('siril-velocidad'));
  await pagina.click('#ajustes-defecto');
  comprobar(await pagina.isHidden('#velocidad-resultado'), 'velocidad: sin la medida guardada no hay resultado');
}

// ── Velocidad (H5b): medir los hilos. El generador de tomas de ejemplo solo está en el sitio
// publicado: aquí, uno falso (con el motor real, en tools/test-velocidad-web.sh) ─────────
async function flujoVelocidad(pagina, pref, tema) {
  await pagina.route('**/ejemplo/escena.txt', (r) => r.fulfill({ contentType: 'text/plain', body: `4 4 0 1\n0\n0\n20\n${'0 0 0\n'.repeat(20)}` }));
  await pagina.route('**/ejemplo/generar-tomas.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `export default async () => {
    let n = 0;
    return { callMain: () => 0, FS: { writeFile: (_, t) => { n = Number(t.trim().split('\\n')[3]); }, mkdir() {}, unlink() {}, readFile: () => new Uint8Array(8),
      readdir: () => ['.', '..', ...Array.from({ length: n }, (_, i) => 'light_' + String(i + 1).padStart(3, '0') + '.fits')] } };
  };` }));
  igualTexto([await pagina.textContent('#velocidad-medir'), await pagina.isDisabled('#velocidad-medir'), await pagina.isHidden('#velocidad-resultado')],
    ['Medir', false, true], 'velocidad: sin medir');
  // a mitad: progreso; y cancelar lo deja como estaba
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; window.frenado = SirilSimulado.pausarEn(/^setcpu 7/); });
  await pagina.click('#velocidad-medir');
  await pagina.evaluate(() => window.frenado);
  igualTexto([await pagina.textContent('#velocidad-texto'), await pagina.isHidden('#velocidad-medir')], ['Midiendo con 7 hilos: 2 de 10', true], 'velocidad: midiendo');
  await capturar(pagina, `${pref}-ajustes-velocidad-midiendo`, tema);
  await pagina.click('#velocidad-cancelar');
  await pagina.waitForSelector('#velocidad-medir:not([hidden]):not([disabled])');
  igualTexto([await pagina.textContent('#velocidad-aviso'), await pagina.isHidden('#velocidad-resultado'), await pagina.evaluate(() => SirilSimulado.lineas.at(-1))],
    ['Medida cancelada.', true, 'setcpu 8'], 'velocidad: cancelada');
  // entera: 6 hilos
  await pagina.click('#velocidad-medir');
  await pagina.waitForSelector('#velocidad-resultado:not([hidden])');
  igualTexto([await pagina.$$eval('#velocidad-filas tr', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim())), await pagina.textContent('#velocidad-conclusion'),
    await pagina.textContent('#velocidad-usar')],
  [['8 hilos 3,7 s', '7 hilos 3,4 s', '6 hilos 3,0 s', '4 hilos 3,9 s', '2 hilos 6,7 s'], 'Lo mejor: 6 hilos, 3,0 s. Con todos (8) tarda 3,7 s.', 'Usar 6 hilos'], 'velocidad: medida');
  await capturar(pagina, `${pref}-ajustes-velocidad`, tema);
  await pagina.click('#velocidad-usar');
  igualTexto([await pagina.textContent('#ajustes-hilos-valor'), await pagina.isHidden('#velocidad-usar'), await pagina.isVisible('#velocidad-puesto')],
    ['6', true, true], 'velocidad: usar 6 hilos cambia el ajuste');
}

// ── Catálogos de estrellas (G1b): la tarjeta de Ajustes con los catálogos falsos de
// tools/catalogos-prueba.py (los de verdad, en tools/test-catalogos-web.sh) ────────────
async function flujoCatalogos(pagina, pref, tema) {
  const estado = () => pagina.textContent('#catalogos-estado');
  const esperarEstado = (inicio) => pagina.waitForFunction((x) => {
    const c = document.getElementById('ajustes-catalogos');
    return !c.dataset.mirando && document.getElementById('catalogos-estado').textContent.startsWith(x);
  }, inicio);
  const enOpfs = () => pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await (await AlmacenOpfs.abrir()).listar('catalogos')).map((x) => x.nombre);
  });
  // el último archivo se queda esperando hasta soltarlo: así se ve la descarga a medias
  let soltar = null;
  await pagina.route('**/catalogos/deepstars.dat.gz', async (ruta) => {
    await new Promise((r) => { soltar = r; });
    await ruta.continue().catch(() => {});
  });
  const retenido = () => pagina.waitForFunction(() => !document.getElementById('catalogos-cancelar').hidden &&
    /^Descargando deepstars\.dat: /.test(document.getElementById('catalogos-texto').textContent));

  await pagina.click('.navegacion a[data-vista="ajustes"]');
  await esperarEstado('Sin descargar');
  igualTexto([await estado(), await pagina.textContent('#catalogos-descargar'), await pagina.isHidden('#catalogos-borrar')],
    ['Sin descargar. Ocupan 962,8 kB en el navegador; la descarga es de 929,6 kB.', 'Descargar (929,6 kB)', true], 'catálogos: sin descargar');

  // cancelar a medias no deja nada
  await pagina.click('#catalogos-descargar');
  await retenido();
  await pagina.click('#catalogos-cancelar');
  soltar();
  await esperarEstado('Sin descargar');
  igualTexto([await enOpfs(), await pagina.isHidden('#catalogos-error')], [[], true], 'catálogos: cancelar no deja nada');

  // descargar: a medias (captura) y terminada
  await pagina.click('#catalogos-descargar');
  await retenido();
  igualTexto([await estado(), await pagina.isVisible('#catalogos-cancelar'), await pagina.isHidden('#catalogos-descargar')],
    ['Descargando…', true, true], 'catálogos: descargando');
  await capturar(pagina, `${pref}-ajustes-catalogos-descargando`, tema);
  soltar();
  await esperarEstado('Descargados');
  igualTexto([await estado(), await enOpfs()],
    ['Descargados el 14 de diciembre de 2026: 962,8 kB. Siril los usa para reconocer las estrellas sin conexión.',
      ['deepstars.dat', 'instalado.json', 'namedstars.dat', 'unnamedstars.dat']], 'catálogos: descargados');
  await capturar(pagina, `${pref}-ajustes-catalogos`, tema);
  await pagina.unroute('**/catalogos/deepstars.dat.gz');

  // comprobar: bien; con un byte cambiado, dañados y borrados
  await pagina.click('#catalogos-comprobar');
  await esperarEstado('Comprobados');
  igualTexto(await estado(), 'Comprobados: están bien.', 'catálogos: comprobados');
  await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const a = await AlmacenOpfs.abrir();
    const d = await a.leer('catalogos/deepstars.dat');
    d[1000] ^= 0xff;
    await a.escribir('catalogos/deepstars.dat', d);
  });
  await pagina.click('#catalogos-comprobar');
  await esperarEstado('Sin descargar');
  igualTexto([await pagina.textContent('#catalogos-error'), await enOpfs(), await pagina.isVisible('#catalogos-descargar')],
    ['deepstars.dat llegó dañado. Vuelve a descargarlos.', [], true], 'catálogos: dañados, borrados');
  await capturar(pagina, `${pref}-ajustes-catalogos-error`, tema);

  // con datos móviles avisa y pide pulsar otra vez
  await pagina.evaluate(() => Object.defineProperty(navigator, 'connection', { value: { type: 'cellular' }, configurable: true }));
  await pagina.click('#catalogos-descargar');
  igualTexto([await pagina.textContent('#catalogos-aviso'), await pagina.textContent('#catalogos-descargar'), await pagina.isHidden('#catalogos-error')],
    ['Parece que estás con datos móviles: la descarga es de 929,6 kB. Mejor con Wi‑Fi.', 'Descargar igualmente', true], 'catálogos: aviso de datos móviles');
  await pagina.click('#catalogos-descargar');
  await esperarEstado('Descargados');
  await pagina.evaluate(() => { delete navigator.connection; });
  // borrar
  await pagina.click('#catalogos-borrar');
  await esperarEstado('Sin descargar');
  igualTexto([await enOpfs(), await pagina.isHidden('#catalogos-aviso')], [[], true], 'catálogos: borrados');
}

// ── Astrometría (G2b): la pantalla con el motor simulado. Sin catálogos, el aviso; con los
// catálogos falsos, buscar el objeto, la cámara y un fallo de Siril explicado; resuelta, con
// un astrometria.json ya guardado (la resolución de verdad, en tools/test-astrometria-web.sh) ──
async function flujoAstrometria(pagina, pref, tema) {
  const ple = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await new Proyectos(await AlmacenOpfs.abrir()).listar()).find((p) => p.nombre === 'Pléyades').id;
  });
  const abrir = async () => {
    await pagina.goto(`${url}#/astrometria/${ple}`);
    await pagina.reload();   // con la misma dirección, goto no recarga
    await pagina.waitForSelector('.vista[data-vista="astrometria"]:not([hidden]):not([data-mirando])', { state: 'attached' });
    await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  };
  // desde el visor
  await pagina.goto(`${url}#/visor/${ple}`);
  await pagina.waitForSelector('#visor-astrometria:not([hidden])');
  await pagina.click('#visor-astrometria');
  await pagina.waitForSelector('.vista[data-vista="astrometria"]:not([hidden]):not([data-mirando])', { state: 'attached' });
  // sin catálogos (flujoCatalogos los borró): aviso y sin poder resolver
  await pagina.waitForSelector('#astrometria-catalogos:not([hidden])');
  igualTexto([await pagina.textContent('#astrometria-nombre'), await pagina.textContent('#astrometria-exif'), await pagina.isDisabled('#astrometria-resolver')],
    ['Pléyades', 'La foto no dice su focal: elige la cámara con la que la sacaste.', true], 'astrometría: sin catálogos ni focal');
  await capturar(pagina, `${pref}-astrometria-sin-catalogos`, tema);

  // con los catálogos (falsos): buscar, elegir y la cámara
  await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const { descargarCatalogos } = await import('./catalogos.js');
    await descargarCatalogos({ almacen: await AlmacenOpfs.abrir(), base: new URL('../catalogos/', location.href) });
  });
  await abrir();
  await pagina.fill('#astrometria-buscar', 'pley');
  igualTexto(await pagina.$$eval('#astrometria-sugerencias button span', (l) => l.map((x) => x.textContent)),
    ['M45 · Pléyades', 'Pléyades del Sur'], 'astrometría: buscar «pley»');
  await pagina.click('#astrometria-camaras button:nth-child(3)');
  igualTexto(await pagina.inputValue('#astrometria-focal'), '67', 'astrometría: la cámara pone la focal');
  await capturar(pagina, `${pref}-astrometria-buscar`, tema);
  await pagina.click('#astrometria-sugerencias button');
  igualTexto([await pagina.textContent('#astrometria-elegido'), await pagina.isDisabled('#astrometria-resolver')],
    ['Centro aproximado: M45 · Pléyades03h 47m 24s · +24° 07′ 00″', false], 'astrometría: objeto elegido');
  // Siril no encuentra la solución
  await pagina.evaluate(() => SirilSimulado.fallarEn(/^platesolve/,
    ['Plate solving failed: Siril near solver could not find a solution over the search radius (10.0 deg)']));
  await pagina.click('#astrometria-resolver');
  await pagina.waitForSelector('#astrometria-error:not([hidden])');
  igualTexto([await pagina.textContent('#astrometria-error-titulo'), (await pagina.textContent('#astrometria-error-ayuda')).slice(0, 48),
    await pagina.textContent('#astrometria-error-detalle')],
  ['No se encontró qué parte del cielo es.', 'Comprueba que M45 · Pléyades esté cerca del cent',
    'Plate solving failed: Siril near solver could not find a solution over the search radius (10.0 deg)'],
  'astrometría: fallo explicado');
  const lineas = await pagina.evaluate(() => SirilSimulado.lineas);
  comprobar(lineas.some((l) => /^set core\.catalogue_tycho2=\/opfs\/catalogos\//.test(l)) &&
    lineas.some((l) => l === `platesolve 56.8500,24.1167 -focal=67.00 -pixelsize=30.000 -nocrop -radius=10.0`) && lineas.includes("crop 113 75 974 650"), "astrometría: catálogos, recorte central y platesolve con la focal elegida");
  await capturar(pagina, `${pref}-astrometria-error`, tema);

  // resuelta: una solución guardada (la del Pléyades de tools/test-catalogos-web.sh: 20″/px)
  await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const al = await AlmacenOpfs.abrir();
    const r = await al.archivo(`proyectos/${id}/resultado.fit`);
    await al.escribir(`proyectos/${id}/astrometria.json`, JSON.stringify({
      version: 1, fecha: '2026-12-14T21:00:00.000Z', objeto: 'm:M45', focal35: 67, tamano: [1200, 800], resultadoModificado: r.lastModified, ms: 2100,
      solucion: { ra: 56.75, dec: 24.12, segundos: 20.02, giro: 3.4, campo: [6.673, 4.449] },
      wcs: { crpix: [600.5, 400.5], crval: [56.75, 24.12], cd: [[-0.00556, 0], [0, 0.00556]], a: null, b: null, ap: null, bp: null },
    }));
  }, ple);
  await abrir();
  await pagina.waitForSelector('#astrometria-solucion:not([hidden])');
  igualTexto(await pagina.$$eval('#astrometria-solucion dd', (l) => l.map((x) => x.textContent)),
    ['03h 47m 00s · +24° 07′ 12″', '20,02″ por píxel', '6,7° × 4,4°', '3,4°', 'M45 · Pléyades, a 0,1° del centro'], 'astrometría: resuelta');
  await capturar(pagina, `${pref}-astrometria-resuelta`, tema);

  // y el visor la anota (G2c): constelaciones, objetos y estrellas sobre la foto
  await pagina.goto(`${url}#/visor/${ple}`);
  await pagina.reload();
  await pagina.waitForSelector('#visor-marco[data-listo="si"][data-etiquetas]:not([data-etiquetas="0"])', { state: 'attached' });
  igualTexto(await pagina.evaluate(() => [document.getElementById('visor-capas').hidden,
    [...document.querySelectorAll('#visor-capas [aria-pressed="true"]')].map((b) => b.textContent)]),
  [false, ['Constelaciones', 'Objetos', 'Estrellas']], 'visor: anotaciones con las tres capas');
  await capturar(pagina, `${pref}-visor-anotado`, tema, IMAGEN);

  // color fotométrico en Editar (G3b): con el resultado en color y resuelto (cabecera con el
  // WCS, como la deja Astrometría) y los catálogos, PCC corre al preparar la vista previa
  const original = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const al = await AlmacenOpfs.abrir();
    const antes = await al.leer(`proyectos/${id}/resultado.fit`);
    const t = [['SIMPLE', 'T'], ['BITPIX', '-32'], ['NAXIS', '3'], ['NAXIS1', '1200'], ['NAXIS2', '800'], ['NAXIS3', '3'],
      ['CTYPE1', "'RA---TAN'"], ['CTYPE2', "'DEC--TAN'"]]
      .map(([k, v]) => `${k.padEnd(8)}= ${v.padStart(20)}`.padEnd(80)).join('') + 'END'.padEnd(80);
    await al.escribir(`proyectos/${id}/resultado.fit`, new TextEncoder().encode(t.padEnd(2880)));
    return Array.from(antes);
  }, ple);
  await pagina.goto(`${url}#/editar/${ple}`);
  await pagina.reload();
  await pagina.waitForSelector('#editar-pcc[data-estado="no"]', { state: 'attached' });
  await pagina.waitForSelector('#editar-previa[data-listo="si"]', { state: 'attached' });
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.click('#editar-pcc-metodo [data-pcc="pcc"]');
  await pagina.waitForSelector('#editar-pcc[data-estado="aplicado"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('editar-previa').dataset.listo === 'si' && document.getElementById('editar-calculando').hidden);
  const lineasPcc = await pagina.evaluate(() => SirilSimulado.lineas.splice(0));
  const iPcc = lineasPcc.indexOf('pcc');
  comprobar(iPcc > 1 && lineasPcc[iPcc - 1].startsWith('set core.catalogue_') && lineasPcc.slice(0, iPcc).includes('load resultado') &&
    lineasPcc[iPcc + 1] === 'resample -maxdim=1024', 'editar: PCC sobre el resultado entero, con los catálogos, antes de reducirlo');
  igualTexto([await pagina.textContent('#editar-pcc-estado'), (await pagina.textContent('#editar-comandos')).split('\n')[0]],
    ['Siril midió 412 estrellas y aplica estos factores: R\u00a01,000 · G\u00a00,812 · B\u00a00,655.', 'pcc'], 'editar: factores de PCC en la tarjeta');
  await capturar(pagina, `${pref}-editar-pcc`, tema);
  // y se deja como estaba
  await pagina.click('#editar-pcc-metodo [data-pcc="no"]');
  await pagina.waitForSelector('#editar-pcc[data-estado="no"]', { state: 'attached' });
  await pagina.waitForFunction(() => document.getElementById('editar-previa').dataset.listo === 'si');
  await pagina.evaluate(async ([id, bytes]) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const al = await AlmacenOpfs.abrir();
    await al.escribir(`proyectos/${id}/resultado.fit`, new Uint8Array(bytes));
    // la astrometría guardada sigue valiendo (los mismos píxeles): para que el visor siga anotando
    const a = JSON.parse(await al.leerTexto(`proyectos/${id}/astrometria.json`));
    a.resultadoModificado = (await al.archivo(`proyectos/${id}/resultado.fit`)).lastModified;
    await al.escribir(`proyectos/${id}/astrometria.json`, JSON.stringify(a));
  }, [ple, original]);
}

// ── Visor (E9): gestos de verdad sobre el resultado de Pléyades ──────────────
// Estado del encuadre (lo publica vista-visor.js en el marco) y dónde está el marco
const estadoVisor = (pagina) => pagina.$eval('#visor-marco', (m) => {
  const r = m.getBoundingClientRect();
  return { s: Number(m.dataset.escala), x: Number(m.dataset.x), y: Number(m.dataset.y), ajustada: m.dataset.ajustada === 'si',
    l: r.left, t: r.top, w: r.width, h: r.height, zoom: document.getElementById('visor-zoom').textContent };
});
// punto de la imagen bajo (px, py) del marco
const bajo = (e, px, py) => [(px - e.x) / e.s, (py - e.y) / e.s];
const cerca = (a, b, tol) => Math.abs(a - b) <= tol;
// los pointermove llegan alineados con los fotogramas: dar tiempo a que se procesen. Con el
// reloj fijo de Playwright, requestAnimationFrame y setTimeout de la página no avanzan, así
// que se espera desde Node y se hace una ida y vuelta con la página
const fotogramas = async (pagina) => {
  await new Promise((r) => setTimeout(r, 60));
  await pagina.evaluate(() => 0);
};
// toques de verdad (como los del móvil: Chromium los convierte en pointer events táctiles)
async function toques(cdp, tipo, puntos) {
  await cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: puntos.map(([x, y], id) => ({ x, y, id })) });
}

async function flujoVisor(pagina, pref, tema, tactil) {
  const marcoListo = () => pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]', { state: 'attached' });
  // desde el resultado del procesado
  await pagina.click('#procesar-ver');
  await marcoListo();
  const e0 = await estadoVisor(pagina);
  igualTexto([await pagina.textContent('#visor-nombre'), await pagina.textContent('#visor-datos'),
    await pagina.getAttribute('.navegacion a[data-vista="proyectos"]', 'aria-current'), await pagina.getAttribute('#visor-volver', 'href')],
  ['Pléyades', '1200×800 px · estirado para verlo', 'page', await pagina.evaluate(() => `#/proyecto/${location.hash.split('/').pop()}`)],
  'visor: se abre desde el resultado, con el tamaño del FITS');
  const ajuste = Math.min(e0.w / 1200, e0.h / 800);
  comprobar(e0.ajustada && cerca(e0.s, ajuste, 1e-4) && cerca(e0.x, (e0.w - 1200 * ajuste) / 2, 0.01) && cerca(e0.y, (e0.h - 800 * ajuste) / 2, 0.01) &&
    e0.zoom === `${Math.round(ajuste * 100)} %` && await pagina.isDisabled('#visor-ajustar') && await pagina.isDisabled('#visor-menos'),
  `visor: ajustada y centrada (${e0.zoom})`);
  await capturar(pagina, `${pref}-visor-ajustado`, tema, IMAGEN);

  let [cx, cy] = [e0.w / 2, e0.h / 2];        // punto del marco donde se hacen los gestos
  // en la ventana, en píxeles enteros (los toques de CDP se redondean)
  const [vx, vy] = [Math.round(e0.l + cx), Math.round(e0.t + cy)];
  [cx, cy] = [vx - e0.l, vy - e0.t];
  if (tactil) {
    const cdp = await pagina.context().newCDPSession(pagina);
    // pellizco: los dedos se separan de 80 a 240 px (×3) y bajan 30 px a la vez
    const antes = bajo(e0, cx, cy);
    await toques(cdp, 'touchStart', [[vx - 40, vy], [vx + 40, vy]]);
    for (let i = 1; i <= 8; i++) {
      const [d, b] = [40 + 10 * i, 30 * i / 8];
      await toques(cdp, 'touchMove', [[vx - d, vy + b], [vx + d, vy + b]]);
    }
    await toques(cdp, 'touchEnd', []);
    await fotogramas(pagina);
    const e1 = await estadoVisor(pagina);
    const despues = bajo(e1, cx, cy + 30);
    comprobar(cerca(e1.s, e0.s * 3, 1e-3) && cerca(despues[0], antes[0], 0.5) && cerca(despues[1], antes[1], 0.5),
      `gestos: pellizco ×3 (${e0.zoom} → ${e1.zoom}) y el punto entre los dedos los sigue (${antes.map((v) => v.toFixed(1))} → ${despues.map((v) => v.toFixed(1))})`);
    // arrastrar con un dedo
    await toques(cdp, 'touchStart', [[vx, vy]]);
    for (let i = 1; i <= 5; i++) await toques(cdp, 'touchMove', [[vx - 12 * i, vy - 8 * i]]);
    await toques(cdp, 'touchEnd', []);
    await fotogramas(pagina);
    const e2 = await estadoVisor(pagina);
    comprobar(cerca(e2.x - e1.x, -60, 0.02) && cerca(e2.y - e1.y, -40, 0.02) && e2.s === e1.s, 'gestos: arrastrar con un dedo mueve lo mismo que el dedo');
    // arrastrar mucho: se para en el borde
    await toques(cdp, 'touchStart', [[vx, vy]]);
    for (let i = 1; i <= 5; i++) await toques(cdp, 'touchMove', [[vx + 300 * i, vy + 300 * i]]);
    await toques(cdp, 'touchEnd', []);
    await fotogramas(pagina);
    const e3 = await estadoVisor(pagina);
    comprobar(e3.x === 0 && e3.y === 0 && e3.s === e1.s, 'gestos: arrastrar no deja hueco (se para en el borde)');
    // doble toque: vuelve a ajustada; otro, a 1:1 en ese punto
    const tocarDos = async () => {
      for (let k = 0; k < 2; k++) { await toques(cdp, 'touchStart', [[vx, vy]]); await toques(cdp, 'touchEnd', []); }
      await fotogramas(pagina);
    };
    await tocarDos();
    const e4 = await estadoVisor(pagina);
    comprobar(e4.ajustada && cerca(e4.s, e0.s, 1e-4), 'gestos: doble toque con zoom vuelve a ajustada');
    await tocarDos();
    const e5 = await estadoVisor(pagina);
    const [a5, b5] = [bajo(e4, cx, cy), bajo(e5, cx, cy)];
    // a 1:1, o al doble de ajustada si 1:1 agranda menos (en la tableta la imagen casi cabe a 1:1)
    const alTocar = `${Math.round(Math.max(1, 2 * e4.s) * 100)} %`;
    comprobar(e5.zoom === alTocar && cerca(a5[0], b5[0], 0.5) && cerca(a5[1], b5[1], 0.5), `gestos: doble toque ajustada → ${alTocar} en el punto tocado`);
    // dos toques lejos no son doble toque (el tiempo entre toques lo prueban las pruebas
    // unitarias de esDobleToque: con el reloj fijo de Playwright el tiempo de la página no avanza)
    await toques(cdp, 'touchStart', [[vx, vy]]); await toques(cdp, 'touchEnd', []);
    await toques(cdp, 'touchStart', [[vx + 80, vy]]); await toques(cdp, 'touchEnd', []);
    await fotogramas(pagina);
    comprobar((await estadoVisor(pagina)).zoom === alTocar, 'gestos: dos toques lejos no son doble toque');
    await cdp.detach();
  } else {
    // rueda del ratón: acerca bajo el puntero
    const antes = bajo(e0, cx, cy);
    await pagina.mouse.move(vx, vy);
    await pagina.mouse.wheel(0, -300);
    await fotogramas(pagina);
    const e1 = await estadoVisor(pagina);
    const despues = bajo(e1, cx, cy);
    comprobar(cerca(e1.s / e0.s, Math.exp(0.6), 1e-3) && cerca(despues[0], antes[0], 0.5) && cerca(despues[1], antes[1], 0.5),
      `gestos: la rueda acerca bajo el puntero (${e0.zoom} → ${e1.zoom})`);
    // arrastrar con el ratón
    await pagina.mouse.down();
    for (let i = 1; i <= 5; i++) await pagina.mouse.move(vx - 12 * i, vy - 8 * i);
    await pagina.mouse.up();
    await fotogramas(pagina);
    const e2 = await estadoVisor(pagina);
    comprobar(cerca(e2.x - e1.x, -60, 0.02) && cerca(e2.y - e1.y, -40, 0.02), 'gestos: arrastrar con el ratón');
    // doble clic: ajustada; otro, 1:1 en ese punto
    await pagina.mouse.dblclick(vx, vy);
    await fotogramas(pagina);
    const e4 = await estadoVisor(pagina);
    comprobar(e4.ajustada, 'gestos: doble clic con zoom vuelve a ajustada');
    await pagina.mouse.dblclick(vx, vy);
    await fotogramas(pagina);
    const e5 = await estadoVisor(pagina);
    const [a5, b5] = [bajo(e4, cx, cy), bajo(e5, cx, cy)];
    // a 1:1, o al doble de ajustada si 1:1 se ve más pequeño (aquí dpr = 1: 1:1 es escala 1)
    const esperado = `${Math.round(Math.max(1, 2 * e4.s) * 100)} %`;
    comprobar(e5.zoom === esperado && cerca(a5[0], b5[0], 0.5) && cerca(a5[1], b5[1], 0.5), `gestos: doble clic ajustada → ${esperado} en ese punto`);
    // la rueda no pasa del máximo (800 %) ni baja de ajustada
    await pagina.mouse.wheel(0, -5000);
    await fotogramas(pagina);
    comprobar((await estadoVisor(pagina)).zoom === '800 %' && await pagina.isDisabled('#visor-mas'), 'gestos: máximo 800 %');
    await pagina.mouse.wheel(0, 5000);
    await fotogramas(pagina);
    comprobar((await estadoVisor(pagina)).ajustada, 'gestos: mínimo, la imagen entera');
  }

  // botones y teclado
  await pagina.click('#visor-ajustar').catch(() => {});
  await pagina.click('#visor-mas');
  comprobar(cerca((await estadoVisor(pagina)).s, e0.s * 1.5, 1e-3), 'botones: + acerca ×1,5');
  await pagina.click('#visor-menos');
  comprobar((await estadoVisor(pagina)).ajustada, 'botones: − aleja');
  await pagina.focus('#visor-marco');
  await pagina.keyboard.press('1');
  const k1 = await estadoVisor(pagina);
  await pagina.keyboard.press('+');   // con más zoom: a 1:1 la imagen casi cabe en el marco ancho (H1)
  const k3 = await estadoVisor(pagina);
  await pagina.keyboard.press('ArrowRight');
  const k2 = await estadoVisor(pagina);
  await pagina.keyboard.press('0');
  const k4 = await estadoVisor(pagina);
  comprobar(k1.zoom === '100 %' && cerca(k2.x - k3.x, -60, 0.02) && k3.zoom === '150 %' && k4.ajustada, 'teclado: 1, +, flechas y 0');
  // 1:1 con el botón, para la captura (centro de la imagen, píxeles de verdad)
  await pagina.click('#visor-1a1');
  comprobar((await estadoVisor(pagina)).zoom === '100 %' && await pagina.isDisabled('#visor-1a1') && !(await pagina.isDisabled('#visor-ajustar')),
    'botones: 1:1');
  await capturar(pagina, `${pref}-visor-zoom`, tema, IMAGEN);

  // el proyecto ya tiene resultado: «Ver resultado»; otro sin procesar: el visor lo explica
  await pagina.click('#visor-volver');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades' && !document.getElementById('ir-visor').hidden);
  comprobar(await pagina.getAttribute('#ir-visor', 'href') === await pagina.getAttribute('#ir-procesar', 'href').then((h) => h.replace('procesar', 'visor')),
    'proyecto: botón «Ver resultado» cuando ya se procesó');
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("M31 Galaxia de Andrómeda")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'M31 Galaxia de Andrómeda');
  comprobar(await pagina.isHidden('#ir-visor'), 'proyecto sin procesar: sin «Ver resultado»');
  await pagina.evaluate(() => { location.hash = location.hash.replace('#/proyecto/', '#/visor/'); });
  await marcoListo();
  comprobar(await pagina.isHidden('#visor-marco') && await pagina.isVisible('#visor-vacio') && await pagina.isHidden('#visor-controles') &&
    (await pagina.getAttribute('#visor-ir-procesar', 'href')).startsWith('#/procesar/'), 'visor sin resultado: lo explica y lleva a Procesar');
  await capturar(pagina, `${pref}-visor-vacio`, tema);
}

// ── Edición: estirado (E10), fondo, color y curvas (E11) sobre el resultado de Pléyades ──
async function flujoEdicion(pagina, pref, tema) {
  const previaLista = (n) => pagina.waitForFunction((k) => {
    const i = document.getElementById('editar-previa');
    return i.dataset.listo === 'si' && Number(i.dataset.previas) >= k;
  }, n);
  const lineas = () => pagina.evaluate(() => SirilSimulado.lineas.splice(0));
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades' && !document.getElementById('ir-editar').hidden);
  const id = await pagina.evaluate(() => location.hash.split('/').pop());
  const cd = `cd /opfs/proyectos/${id}`;
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.click('#ir-editar');
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"]', { state: 'attached' });
  await previaLista(1);
  igualTexto(await lineas(), [cd, 'load resultado', 'resample -maxdim=1024', 'save edicion-base', 'close',
    cd, 'load edicion-base', 'autostretch -linked -2.8 0.25', 'savejpg edicion-previa 90', 'close'],
  'edición: copia reducida del resultado y vista previa con el automático');
  igualTexto([await pagina.textContent('#editar-nombre'), await pagina.textContent('#editar-estado'),
    await pagina.getAttribute('#editar-metodo [aria-pressed="true"]', 'data-valor'), await pagina.textContent('#editar-comandos'),
    await pagina.$$eval('#editar-controles output', (l) => l.map((x) => x.textContent)), await pagina.isChecked('#editar-enlazado'),
    await pagina.isHidden('#editar-calculando'), await pagina.getAttribute('.navegacion a[data-vista="proyectos"]', 'aria-current')],
  ['Pléyades', 'Vista previa reducida a 1024×683; «Aplicar» trabaja con el resultado entero (1200×800).', 'auto',
    'autostretch -linked -2.8 0.25', ['-2,8 σ', '0,25'], true, true, 'page'], 'edición: valores de Siril por defecto');

  // asinh: al soltar el deslizador se calcula enseguida
  await pagina.click('#editar-metodo [data-valor="asinh"]');
  await previaLista(2);
  await pagina.fill('#editar-fuerza', '700');
  await previaLista(3);
  igualTexto([await pagina.textContent('#editar-comandos'), (await lineas()).filter((l) => /^asinh/.test(l)),
    await pagina.$$eval('#editar-controles output', (l) => l.map((x) => x.textContent))],
  ['asinh -human 126 0', ['asinh -human 50 0', 'asinh -human 126 0'], ['126', '0,000']], 'asinh: deslizador logarítmico y vista previa al soltar');
  await capturar(pagina, `${pref}-editar-asinh`, tema);

  // GHT: LP empuja a SP (Siril exige LP ≤ SP ≤ HP); color por canal
  await pagina.click('#editar-metodo [data-valor="ght"]');
  await previaLista(4);
  await pagina.fill('#editar-LP', '300');
  await previaLista(5);
  await pagina.click('#editar-controles [data-valor="independiente"]');
  await previaLista(6);
  igualTexto(await pagina.textContent('#editar-comandos'), 'ght -D=3 -B=5 -SP=0.15 -LP=0.15 -HP=1 -independent', 'GHT: LP empuja SP y modo de color');
  await capturar(pagina, `${pref}-editar-ght`, tema);

  // un fallo de Siril se explica y no deja la pantalla colgada
  await lineas();
  await pagina.evaluate(() => SirilSimulado.fallarEn(/^ght/));
  await pagina.fill('#editar-D', '500');
  await pagina.waitForSelector('#editar-error:not([hidden])');
  comprobar((await pagina.textContent('#editar-error-titulo')).startsWith('No se pudo calcular la vista previa: Siril no pudo ejecutar «ght -D=5') &&
    !(await pagina.isDisabled('#editar-aplicar')), 'edición: un fallo de Siril se explica');
  await pagina.fill('#editar-D', '394');   // 0,1 + 9,9 · 0,394 = 4,0
  await previaLista(7);
  comprobar(await pagina.isHidden('#editar-error'), 'edición: el error se quita con la siguiente vista previa');

  // E11: fondo automático (antes del estirado), saturación y curvas en luminancia
  const ght = 'ght -D=4 -B=5 -SP=0.15 -LP=0.15 -HP=1 -independent';
  await lineas();
  await pagina.click('#editar-fondo-metodo [data-valor="auto"]');
  await previaLista(8);
  igualTexto([await pagina.$$eval('#editar-fondo-controles output', (l) => l.map((x) => x.textContent)), (await lineas()).slice(2, 4)],
    [['5,0'], ['subsky -auto -scale=5 -simplified -degree=2', ght]], 'fondo: el automático va antes del estirado');
  await pagina.fill('#editar-color-saturacion', '650');   // −1 + 2 · 0,65 = 0,3
  await previaLista(9);
  await pagina.fill('#editar-curvas-medios', '600');
  await previaLista(10);
  await pagina.click('#editar-curvas-controles [data-valor="luminancia"]');
  await previaLista(11);
  const e11 = ['subsky -auto -scale=5 -simplified -degree=2', ght, 'satu 0.3 1', 'curves -channel=l 0,0 0.25,0.25 0.5,0.6 0.75,0.75 1,1'];
  igualTexto([await pagina.textContent('#editar-comandos'), (await lineas()).slice(-6, -2),
    await pagina.$$eval('#editar-color-controles output, #editar-curvas-controles output', (l) => l.map((x) => x.textContent)),
    await pagina.$$eval('#editar-curva-puntos circle', (l) => l.map((c) => c.getAttribute('cy')))],
  [e11.join('\n'), e11, ['0,30', '1,00', '0,250', '0,600', '0,750'], ['75.00', '40.00', '25.00']],
  'color y curvas: comandos en orden, valores y la curva dibujada');
  await capturar(pagina, `${pref}-editar-color`, tema);

  // G4b: nitidez (deconvolución): se rehace la copia de la vista previa, con la PSF comprobada
  await lineas();
  await pagina.click('#editar-nitidez-metodo [data-valor="rl"]');
  await pagina.waitForSelector('#editar-paso-nitidez[data-estado="lista"]', { state: 'attached' });
  await previaLista(12);
  const conNitidez = await lineas();
  igualTexto([conNitidez.slice(0, 7), await pagina.textContent('#editar-nitidez-estado'),
    await pagina.$$eval('#editar-nitidez-controles output', (l) => l.map((x) => x.textContent)),
    await pagina.$$eval('#editar-nitidez-controles .deslizador', (l) => l.map((x) => x.hidden)),
    (await pagina.textContent('#editar-comandos')).split('\n').slice(0, 2), await pagina.isHidden('#editar-progreso')],
  [[cd, 'load resultado', 'resample -maxdim=1024', 'makepsf stars -sym', 'rl -iters=10', 'save edicion-base-2', 'close'],
    'Siril midió la forma de las estrellas en 80 de ellas y tardó 0,0 s en la vista previa.', ['3,0 px', '10'], [true, false],
    ['makepsf stars -sym', 'rl -iters=10'], true], 'nitidez: Richardson-Lucy en la copia reducida, sin la FWHM de la gaussiana');
  await capturar(pagina, `${pref}-editar-nitidez`, tema);
  // gaussiana: la FWHM se ve y va a escala en la copia (1024 / 1200)
  await pagina.click('#editar-nitidez-controles [data-valor="gauss"]');
  await pagina.waitForSelector('#editar-paso-nitidez[data-estado="lista"]', { state: 'attached' });
  await previaLista(13);
  igualTexto([(await lineas()).slice(3, 5), await pagina.$$eval('#editar-nitidez-controles .deslizador', (l) => l.map((x) => x.hidden))],
    [['makepsf manual -gaussian -fwhm=2.56', 'rl -iters=10'], [false, false]], 'nitidez: PSF gaussiana a la escala de la copia');
  await pagina.click('#editar-nitidez-metodo [data-valor="no"]');
  await pagina.waitForSelector('#editar-paso-nitidez[data-estado="no"]', { state: 'attached' });
  await previaLista(14);

  // G5b: reducción de ruido, después de la nitidez; se mide el ruido que queda (bgnoise)
  await lineas();
  await pagina.click('#editar-ruido-metodo [data-valor="media"]');
  await pagina.waitForSelector('#editar-paso-ruido[data-estado="lista"]', { state: 'attached' });
  await previaLista(15);
  igualTexto([(await lineas()).slice(0, 7), await pagina.textContent('#editar-ruido-estado'),
    await pagina.$$eval('#editar-ruido-controles label', (l) => l.map((x) => x.textContent)),
    (await pagina.textContent('#editar-comandos')).split('\n')[0], await pagina.isHidden('#editar-progreso')],
  [[cd, 'load resultado', 'resample -maxdim=1024', 'bgnoise', 'denoise -mod=0.8', 'bgnoise', 'save edicion-base-4'],
    'Queda el 31 % del ruido del fondo; 0,0 s en la vista previa.', ['Más detalle (DA3D: 5 a 10 veces más lento)'],
    'denoise -mod=0.8', true], 'ruido: preajuste Media en la copia reducida, con el ruido que queda');
  await capturar(pagina, `${pref}-editar-ruido`, tema);
  await pagina.check('#editar-ruido-detalle');
  await pagina.waitForSelector('#editar-paso-ruido[data-estado="lista"]', { state: 'attached' });
  await previaLista(16);
  igualTexto((await lineas()).slice(4, 5), ['denoise -mod=0.8 -da3d'], 'ruido: más detalle (DA3D)');
  await pagina.click('#editar-ruido-metodo [data-valor="no"]');
  await pagina.waitForSelector('#editar-paso-ruido[data-estado="no"]', { state: 'attached' });
  await previaLista(17);

  // G6b: «Deshacer» vuelve a los ajustes de antes; la copia con el ruido ya estaba preparada y no
  // se rehace (solo la vista previa). «Rehacer» con el teclado.
  const botones = () => pagina.evaluate(() => ['deshacer', 'rehacer'].map((b) => {
    const x = document.getElementById(`editar-${b}`);
    return [x.dataset.pasos, x.disabled, x.title];
  }).concat([document.getElementById('editar-previa').dataset.bases]));
  igualTexto(await botones(), [['17', false, 'Deshacer: Ruido'], ['0', true, 'Rehacer'], '5'], 'deshacer: 17 cambios, ninguno para rehacer');
  await lineas();
  await pagina.click('#editar-deshacer');
  await pagina.waitForSelector('#editar-paso-ruido[data-estado="lista"]', { state: 'attached' });
  await previaLista(18);
  igualTexto([await lineas(), await pagina.isChecked('#editar-ruido-detalle'), await botones()],
    [[cd, 'load edicion-base-2', ...e11, 'savejpg edicion-previa 90', 'close'], true,
      [['16', false, 'Deshacer: Ruido'], ['1', false, 'Rehacer: Ruido'], '5']], 'deshacer: Media con más detalle otra vez, sin rehacer la copia');
  await capturar(pagina, `${pref}-editar-deshacer`, tema);
  await pagina.keyboard.press('Control+Shift+Z');
  await pagina.waitForSelector('#editar-paso-ruido[data-estado="no"]', { state: 'attached' });
  await previaLista(19);
  igualTexto([await lineas(), await botones()], [[cd, 'load edicion-base', ...e11, 'savejpg edicion-previa 90', 'close'],
    [['17', false, 'Deshacer: Ruido'], ['0', true, 'Rehacer'], '5']], 'rehacer (Ctrl+Mayús+Z): sin ruido otra vez');

  // aplicar al resultado entero
  await lineas();
  await pagina.click('#editar-aplicar');
  await pagina.waitForSelector('#editar-resultado:not([hidden])');
  igualTexto([await lineas(), await pagina.textContent('#editar-resultado')],
    [[cd, 'load resultado', ...e11, 'save editado', 'savejpg vista 90', 'close'],
      'Aplicado al resultado: Fondo automático · suavidad 5; GHT · fuerza (d) 4 · concentración (b) 5 · punto de simetría (sp) 0,15 · proteger sombras (lp) 0,15 · proteger luces (hp) 1; Saturación +0,3 · proteger el fondo 1; Curvas (luminancia) · 0,25 · 0,6 · 0,75. Guardado como editado.fit; el visor ya lo muestra.'],
  'aplicar: el resultado entero con los mismos comandos');
  const guardado = await pagina.evaluate(async (i) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    const a = await AlmacenOpfs.abrir();
    return { json: JSON.parse(await a.leerTexto(`proyectos/${i}/edicion.json`)), editado: await a.existe(`proyectos/${i}/editado.fit`) };
  }, id);
  igualTexto([guardado.editado, guardado.json.version, guardado.json.metodos, guardado.json.aplicado.comandos, guardado.json.valores.estirado.asinh.fuerza],
    [true, 2, { fondo: 'auto', nitidez: 'no', ruido: 'no', estirado: 'ght', color: 'si', curvas: 'si', zona: 'no' }, e11, 126], 'aplicar: editado.fit y edicion.json en el proyecto');
  const bajada = pagina.waitForEvent('download');
  await pagina.click('#editar-bajar');
  igualTexto((await bajada).suggestedFilename(), 'Pleyades editado.fit', 'aplicar: descargar el FITS editado');
  await pagina.click('#editar-ver');
  await pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]', { state: 'attached' });
  comprobar(await pagina.textContent('#visor-datos') === '1200×800 px · editado (GHT + fondo + color + curvas)' &&
    (await pagina.getAttribute('#visor-datos', 'title')).startsWith('Fondo automático · suavidad 5; GHT · fuerza (d) 4'), 'visor: muestra la edición aplicada');
  await capturar(pagina, `${pref}-visor-editado`, tema, IMAGEN);

  // al volver (también tras recargar) están los valores guardados
  await pagina.reload();
  await pagina.click('#visor-editar');
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"]', { state: 'attached' });
  igualTexto([await pagina.getAttribute('#editar-metodo [aria-pressed="true"]', 'data-valor'),
    await pagina.getAttribute('#editar-fondo-metodo [aria-pressed="true"]', 'data-valor'), await pagina.textContent('#editar-comandos')],
  ['ght', 'auto', e11.join('\n')], 'edición: al recargar sigue donde estaba');
  await previaLista(1);
}

// ── Exportar y compartir (E12) del resultado editado de Pléyades ─────────────
async function flujoExportar(pagina, pref, tema) {
  const lineas = () => pagina.evaluate(() => SirilSimulado.lineas.splice(0));
  const listo = (n) => pagina.waitForFunction((k) => Number(document.getElementById('exportar-listo').dataset.preparados) >= k, n);
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades' && !document.getElementById('ir-exportar').hidden);
  const id = await pagina.evaluate(() => location.hash.split('/').pop());
  // el menú de compartir de Android, simulado: Chromium de escritorio no lo tiene. Como Chrome,
  // no deja compartir FITS
  await pagina.evaluate(() => {
    window.compartidos = [];
    navigator.share = async (d) => { window.compartidos.push(...d.files.map((f) => `${f.name} (${f.type})`)); };
    navigator.canShare = (d) => !d.files.some((f) => f.type === 'application/fits');
  });
  await lineas();
  await pagina.click('#ir-exportar');
  await pagina.waitForSelector('.vista[data-vista="exportar"]:not([hidden]) #exportar-cuerpo[data-listo="si"]', { state: 'attached' });
  const estado = () => pagina.evaluate(() => {
    const t = (x) => document.getElementById(x).textContent;
    const pulsado = (g) => document.querySelector(`#${g} [aria-pressed="true"]`)?.dataset.valor;
    return [pulsado('exportar-origen-grupo'), pulsado('exportar-formato'), pulsado('exportar-tamano'), t('exportar-origen'),
      t('exportar-formato-texto'), t('exportar-medidas'), t('exportar-comandos'),
      [...document.querySelectorAll('#exportar-tamano button')].map((b) => b.disabled)];
  });
  igualTexto(await estado(), ['editado', 'jpg', 'original', 'La imagen editada (GHT + fondo + color + curvas).',
    'Para compartir y verla en cualquier sitio. 8 bits, con pérdida.', '1200×800 px', 'load editado\nsavejpg exportar 95', [false, true, true]],
  'exportar: por defecto JPG de la imagen editada; no se reduce lo que ya es pequeño');
  comprobar(await pagina.textContent('.navegacion a[aria-current="page"]') !== null && await pagina.isVisible('#exportar-opciones-jpg') &&
    await pagina.isHidden('#exportar-opciones-tif') && await pagina.isHidden('#exportar-listo') && (await lineas()).length === 0,
  'exportar: abrir no ejecuta nada en Siril');
  await capturar(pagina, `${pref}-exportar`, tema);

  // TIFF de 32 bits y FITS lineal: comandos
  await pagina.click('#exportar-formato [data-valor="tif"]');
  await pagina.click('#exportar-bits [data-valor="32"]');
  igualTexto([await pagina.textContent('#exportar-comandos'), await pagina.isVisible('#exportar-opciones-tif'), await pagina.isHidden('#exportar-opciones-jpg')],
    ['load editado\nsavetif32 exportar -deflate', true, true], 'exportar: TIFF de 32 bits comprimido');
  await pagina.click('#exportar-origen-grupo [data-valor="lineal"]');
  await pagina.click('#exportar-formato [data-valor="fit"]');
  igualTexto([await pagina.textContent('#exportar-comandos'), await pagina.textContent('#exportar-origen')],
    ['load resultado\nsave exportar', 'El resultado del apilado sin estirar, para seguir procesando en otro programa.'], 'exportar: FITS lineal, sin estirar');
  await pagina.click('#exportar-formato [data-valor="png"]');
  igualTexto(await pagina.textContent('#exportar-comandos'), 'load resultado\nautostretch -linked\nsavepng exportar', 'exportar: PNG lineal, con el estirado automático');

  // preparar el JPG de la imagen editada y compartirlo
  await pagina.click('#exportar-origen-grupo [data-valor="editado"]');
  await pagina.click('#exportar-formato [data-valor="jpg"]');
  await pagina.fill('#exportar-calidad', '90');
  await pagina.click('#exportar-preparar');
  await listo(1);
  const cd = `cd /opfs/proyectos/${id}`;
  igualTexto([await lineas(), await pagina.textContent('#exportar-listo-nombre'), (await pagina.textContent('#exportar-listo-datos')).split(' · ')[0],
    await pagina.isEnabled('#exportar-compartir'), await pagina.isHidden('#exportar-nota-compartir')],
  [[cd, 'load editado', 'savejpg exportar 90', 'close'], 'Pleyades.jpg', '1200×800 px', true, true], 'exportar: JPG preparado, se puede compartir');
  await pagina.click('#exportar-compartir');
  await pagina.waitForFunction(() => window.compartidos.length > 0);
  igualTexto(await pagina.evaluate(() => window.compartidos), ['Pleyades.jpg (image/jpeg)'], 'compartir: el menú recibe el JPG');
  await capturar(pagina, `${pref}-exportar-listo`, tema);

  // cambiar una opción deja de valer el archivo preparado; el FITS no se puede compartir
  await pagina.click('#exportar-formato [data-valor="fit"]');
  comprobar(await pagina.isHidden('#exportar-listo'), 'exportar: al cambiar el formato, hay que volver a preparar');
  await pagina.click('#exportar-preparar');
  await listo(2);
  igualTexto([await lineas(), await pagina.isDisabled('#exportar-compartir'), await pagina.textContent('#exportar-nota-compartir')],
    [[cd, 'load editado', 'save exportar', 'close'], true,
      'El navegador no deja compartir archivos FITS: descárgalo y compártelo desde la carpeta de descargas.'], 'exportar: FITS, sin compartir y lo explica');
  const bajada = pagina.waitForEvent('download');
  await pagina.click('#exportar-bajar');
  igualTexto((await bajada).suggestedFilename(), 'Pleyades.fit', 'exportar: descargar el FITS');
  const quedan = await pagina.evaluate(async (i) => {
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await (await AlmacenOpfs.abrir()).listar(`proyectos/${i}`)).map((e) => e.nombre).filter((n) => n.startsWith('exportar'));
  }, id);
  igualTexto(quedan, ['exportar.fit'], 'exportar: solo queda el último archivo preparado');
}

function igualTexto(a, b, texto) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  comprobar(x === y, x === y ? texto : `${texto}: ${x} ≠ ${y}`);
}

/** Puntos del fondo a mano (H3), con un lápiz simulado (eventos de puntero «pen» por CDP). */
async function flujoPuntos(pagina, pref, tema) {
  const id = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await new Proyectos(await AlmacenOpfs.abrir()).listar()).find((p) => p.nombre === 'Pléyades').id;
  });
  const archivo = `proyectos/${id}/edicion.json`;
  const guardada = await pagina.evaluate(async (r) => (await (await import('./almacen.js')).AlmacenOpfs.abrir()).leerTexto(r).catch(() => null), archivo);
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(() => {
    window.cargas = [];
    const c = document.getElementById('editar-cuerpo');
    new MutationObserver(() => cargas.push([c.dataset.listo, c.inert, document.querySelector('.panel-edicion').inert])).observe(c, { attributeFilter: ['data-listo'] });
  });
  await pagina.goto(`${url}#/editar/${id}`);
  const lista = () => pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"] #editar-previa[data-listo="si"]');
  await pagina.waitForFunction(() => cargas.at(-1)?.[0] === 'si');
  await lista();
  igualTexto(await pagina.evaluate(() => cargas), [['no', true, true], ['si', false, false]], 'editar: los controles no se tocan hasta que carga el proyecto');
  const cdp = await pagina.context().newCDPSession(pagina);
  const lapiz = (type, x, y, buttons = 0, button = 'none') => cdp.send('Input.dispatchMouseEvent',
    { type, x, y, buttons, button, pointerType: 'pen', clickCount: type === 'mouseMoved' ? 0 : 1, force: buttons ? 0.5 : 0 });
  // de fracción de la foto a px de la ventana (la foto de prueba es de 1200×800)
  const sitio = (fx, fy) => pagina.evaluate(async ([a, b]) => {
    const c = document.getElementById('editar-puntos'), q = c.getBoundingClientRect();
    const r = (await import('./puntos-fondo.js')).rectImagen(c.clientWidth, c.clientHeight, 1200, 800);
    return [q.left + r.x + a * r.w, q.top + r.y + b * r.h];
  }, [fx, fy]);
  const tocar = async (fx, fy) => {
    const [x, y] = await sitio(fx, fy);
    await lapiz('mouseMoved', x, y);
    await lapiz('mousePressed', x, y, 1, 'left');
    await lapiz('mouseReleased', x, y, 0, 'left');
  };
  const puntos = async () => ((await pagina.textContent('#editar-comandos')).match(/^subsky .*-points=(.*)$/m)?.[1] ?? '').split(';').filter(Boolean).map((p) => p.split(',').map(Number));
  const cuantos = () => pagina.$$eval('#editar-puntos .punto-fondo', (l) => l.length);
  const cerca = (a, b) => a.length === b.length && a.every((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 0.012);

  await pagina.click('#editar-fondo-metodo [data-valor="mano"]');
  await pagina.evaluate(() => scrollTo(0, 0));
  await lista();
  comprobar(await pagina.isVisible('#editar-puntos') && await pagina.textContent('#editar-fondo-cuenta') === '0 de 3 puntos: con menos, el fondo se deja como está.' &&
    !(await pagina.textContent('#editar-comandos')).includes('subsky') && await pagina.isDisabled('[data-rol="puntos-borrar"]'), 'puntos: sin puntos, el fondo se deja como está');

  // el lápiz en el aire: sale la lupa, entera y sin tapar la punta, y no pone nada
  let [x, y] = await sitio(0.7, 0.6);
  await lapiz('mouseMoved', x, y);
  const lupa = await pagina.$eval('#editar-lupa', (e) => { const r = e.getBoundingClientRect(); return { ...r.toJSON(), visible: !e.hidden, w: innerWidth, h: innerHeight }; });
  comprobar(lupa.visible && lupa.left >= 0 && lupa.top >= 0 && lupa.right <= lupa.w && lupa.bottom <= lupa.h &&
    !(x > lupa.left && x < lupa.right && y > lupa.top && y < lupa.bottom) && await cuantos() === 0, 'lápiz en el aire: la lupa aparece antes de tocar');
  await capturar(pagina, `${pref}-editar-lupa`, tema, { ...IMAGEN, entera: false });

  // tocar pone puntos donde se toca
  const tres = [[0.1, 0.15], [0.85, 0.2], [0.3, 0.85]];
  for (const p of tres) await tocar(...p);
  await lista();
  comprobar(cerca(await puntos(), tres) && await pagina.textContent('#editar-fondo-cuenta') === '3 puntos.' && await pagina.isHidden('#editar-lupa'),
    `lápiz: tres toques, tres puntos en su sitio (${JSON.stringify(await puntos())})`);
  comprobar((await pagina.evaluate(() => SirilSimulado.lineas.filter((l) => l.startsWith('subsky -rbf -smooth=0.5 -points=')).length)) >= 1, 'lápiz: Siril recibe los puntos');

  // la palma apoyada con el lápiz cerca no cuenta
  if (await pagina.evaluate(() => navigator.maxTouchPoints > 0)) {
    [x, y] = await sitio(0.6, 0.5);
    await lapiz('mouseMoved', x, y);
    await pagina.touchscreen.tap(x, y);
    comprobar(await cuantos() === 3, 'palma: con el lápiz cerca, el dedo no pone puntos');
  }

  // arrastrar mueve; tocar un punto lo quita; el botón del lápiz borra al pasar
  const [a, b] = [await sitio(...tres[1]), await sitio(0.9, 0.7)];
  await lapiz('mouseMoved', ...a);
  await lapiz('mousePressed', ...a, 1, 'left');
  for (const k of [0.3, 0.6, 1]) await lapiz('mouseMoved', a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 1, 'left');
  comprobar(await pagina.isVisible('#editar-lupa') && await pagina.$$eval('.punto-fondo.cogido', (l) => l.length) === 1, 'lápiz: la lupa sigue al punto que se mueve');
  await lapiz('mouseReleased', ...b, 0, 'left');
  await lista();
  comprobar(cerca(await puntos(), [tres[0], [0.9, 0.7], tres[2]]), 'lápiz: arrastrar un punto lo mueve');
  await tocar(0.5, 0.1);
  await tocar(0.9, 0.7);
  await lista();
  comprobar(cerca(await puntos(), [tres[0], tres[2], [0.5, 0.1]]), 'lápiz: tocar un punto lo quita');
  const [c, d] = [await sitio(0.05, 0.15), await sitio(0.5, 0.1)];
  await lapiz('mouseMoved', ...c);
  await lapiz('mousePressed', ...c, 2, 'right');
  for (const k of [0.1, 0.5, 1]) await lapiz('mouseMoved', c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, 2, 'right');
  await lapiz('mouseReleased', ...d, 0, 'right');
  await lista();
  comprobar(await cuantos() === 1 && await pagina.textContent('#editar-fondo-cuenta') === '1 de 3 puntos: con menos, el fondo se deja como está.', 'lápiz: con su botón, borra los puntos por los que pasa');
  await pagina.click('#editar-deshacer');
  await lista();
  comprobar(cerca(await puntos(), [tres[0], tres[2], [0.5, 0.1]]), 'puntos: «Deshacer» los devuelve');

  // el ratón también, y fuera de la foto no se pone nada
  [x, y] = await sitio(0.75, 0.45);
  await pagina.mouse.click(x, y);
  await lista();
  comprobar(await cuantos() === 4, 'ratón: un clic pone un punto');

  // mientras calcula se siguen poniendo puntos, también debajo del cartel «Calculando…»
  await pagina.evaluate(() => { SirilSimulado.pausarEn(/^subsky/); });
  await tocar(0.2, 0.5);
  await pagina.waitForSelector('#editar-calculando:not([hidden])');
  const cartel = await pagina.$eval('#editar-calculando', (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await lapiz('mouseMoved', ...cartel);
  await lapiz('mousePressed', ...cartel, 1, 'left');
  await lapiz('mouseReleased', ...cartel, 0, 'left');
  comprobar(await cuantos() === 6, 'lápiz: el cartel «Calculando…» no tapa los toques');
  await pagina.evaluate(() => SirilSimulado.reanudar());
  await lista();

  await pagina.click('[data-rol="puntos-repartir"]');
  await lista();
  comprobar(await cuantos() === 12 && (await puntos()).length === 12 && await pagina.textContent('#editar-fondo-cuenta') === '12 puntos.', 'puntos: repartir doce');
  await pagina.click('#editar-fondo-controles [data-valor="curvo"]');
  await lista();
  comprobar(/^subsky 2 -points=/m.test(await pagina.textContent('#editar-comandos')) && await pagina.isHidden('#editar-fondo-suavidad'), 'puntos: forma curva, sin suavidad');
  await pagina.evaluate(() => scrollTo(0, 0));
  await capturar(pagina, `${pref}-editar-puntos`, tema, IMAGEN);
  // al volver siguen ahí
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(() => { cargas.length = 0; });
  await pagina.goBack();
  await pagina.waitForFunction(() => cargas.at(-1)?.[0] === 'si');
  await lista();
  comprobar(await cuantos() === 12, 'puntos: al volver a la pantalla siguen ahí');
  await pagina.click('[data-rol="puntos-borrar"]');
  await lista();
  comprobar(await cuantos() === 0, 'puntos: quitar todos');
  await pagina.click('#editar-fondo-metodo [data-valor="no"]');
  await lista();
  comprobar(await pagina.isHidden('#editar-puntos'), 'puntos: con otro método, la capa no está');
  await cdp.detach();
  // la edición, como estaba
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(async ([r, t]) => { const a = await (await import('./almacen.js')).AlmacenOpfs.abrir(); await (t === null ? a.borrar(r) : a.escribir(r, t)); }, [archivo, guardada]);
}

/** La zona pintada (H3b), también con el lápiz simulado. */
async function flujoZona(pagina, pref, tema) {
  const id = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    return (await new Proyectos(await AlmacenOpfs.abrir()).listar()).find((p) => p.nombre === 'Pléyades').id;
  });
  const archivo = `proyectos/${id}/edicion.json`;
  const guardada = await pagina.evaluate(async (r) => (await (await import('./almacen.js')).AlmacenOpfs.abrir()).leerTexto(r).catch(() => null), archivo);
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(() => { document.getElementById('editar-cuerpo').dataset.listo = 'no'; });
  await pagina.goto(`${url}#/editar/${id}`);
  const lista = () => pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"] #editar-previa[data-listo="si"]');
  await lista();
  const cdp = await pagina.context().newCDPSession(pagina);
  const lapiz = (type, [x, y], buttons = 0, button = 'none', force = 0.5) => cdp.send('Input.dispatchMouseEvent',
    { type, x, y, buttons, button, pointerType: 'pen', clickCount: type === 'mouseMoved' ? 0 : 1, force: buttons ? force : 0 });
  const sitio = (f) => pagina.evaluate(async ([a, b]) => {
    const c = document.getElementById('editar-pincel'), q = c.getBoundingClientRect();
    const r = (await import('./puntos-fondo.js')).rectImagen(c.clientWidth, c.clientHeight, 1024, 683);
    return [q.left + r.x + a * r.w, q.top + r.y + b * r.h];
  }, f);
  const trazo = async (puntos, { boton = 1, fuerza = 0.5, soltar = true } = {}) => {
    const q = [];
    for (const p of puntos) q.push(await sitio(p));
    const nombre = boton === 1 ? 'left' : 'right';
    await lapiz('mouseMoved', q[0]);
    await lapiz('mousePressed', q[0], boton, nombre, fuerza);
    for (let i = 1; i < q.length; i++) for (let k = 1; k <= 8; k++)
      await lapiz('mouseMoved', q[i].map((v, j) => q[i - 1][j] + (v - q[i - 1][j]) * k / 8), boton, nombre, fuerza);
    if (soltar) await lapiz('mouseReleased', q.at(-1), 0, nombre);
  };
  const cuadro = () => pagina.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  // opacidad del tinte en un punto de la foto (0 si el tinte no se ve)
  const tinte = async (fx, fy) => { await cuadro(); return pagina.evaluate(([a, b]) => {
    const c = document.getElementById('editar-zona-tinte');
    if (c.hidden || c.closest('[hidden]')) return 0;
    return c.getContext('2d').getImageData(Math.round(a * c.width), Math.round(b * c.height), 1, 1).data[3];
  }, [fx, fy]); };
  const comandos = () => pagina.textContent('#editar-comandos');
  const cuenta = () => pagina.textContent('#editar-zona-cuenta');
  const pincel = (v) => pagina.click(`#editar-zona-controles [data-herramienta="${v}"]`);

  comprobar(await pagina.isHidden('#editar-pincel') && (await pagina.textContent('#editar-zona-controles')) === 'Todo se edita por igual.', 'zona: sin pintar, nada encima de la foto');
  await pagina.click('#editar-zona-metodo [data-valor="si"]');
  await pagina.evaluate(() => scrollTo(0, 0));
  await lista();
  comprobar(await pagina.isVisible('#editar-pincel') && (await cuenta()).startsWith('Todavía no hay nada pintado.') &&
    await pagina.getAttribute('[data-herramienta="pintar"]', 'aria-pressed') === 'true' && await pagina.isDisabled('[data-rol="zona-borrar"]'), 'zona: «Pintar» deja el pincel listo');

  // el lápiz en el aire enseña el tamaño del pincel, sin pintar
  await lapiz('mouseMoved', await sitio([0.5, 0.5]));
  const anillo = await pagina.$eval('#editar-anillo', (e) => [!e.hidden, e.getBoundingClientRect().width / document.getElementById('editar-pincel').clientWidth]);
  comprobar(anillo[0] && Math.abs(anillo[1] - 0.08) < 0.03 && (await cuenta()).startsWith('Todavía no'), `zona: el anillo del pincel antes de tocar (${anillo[1].toFixed(3)})`);

  await trazo([[0.35, 0.4], [0.5, 0.3], [0.65, 0.45]], { soltar: false });
  comprobar(await tinte(0.5, 0.31) > 90 && await tinte(0.1, 0.9) === 0, 'zona: el tinte sigue al lápiz mientras pinta');
  await lapiz('mouseReleased', await sitio([0.65, 0.45]), 0, 'left');
  await lista();
  comprobar(await tinte(0.5, 0.31) > 90 && /^Pintado: el \d+ % de la foto\. Mueve el brillo/.test(await cuenta()) && !(await comandos()).includes('mask'),
    `zona: pintada, y sin ajustes no cambia nada (${await cuenta()})`);

  // apretar más engorda el trazo; la goma y el botón del lápiz borran
  await trazo([[0.2, 0.75], [0.8, 0.75]], { fuerza: 1 });
  await trazo([[0.2, 0.93], [0.8, 0.93]], { fuerza: 0.1 });
  await lista();
  comprobar(await tinte(0.5, 0.75 + 0.07) > 30 && await tinte(0.5, 0.93 + 0.055) < 40, 'zona: la presión del lápiz cambia el ancho');
  await trazo([[0.5, 0.65], [0.5, 1]], { boton: 2 });
  comprobar(await tinte(0.5, 0.75) < 20 && await tinte(0.3, 0.75) > 90, 'zona: el botón del lápiz borra');
  await pincel('borrar');
  await trazo([[0.15, 0.75], [0.85, 0.75]], { fuerza: 1 });
  await trazo([[0.15, 0.93], [0.85, 0.93]], { fuerza: 1 });
  comprobar(await tinte(0.3, 0.75) < 20 && await tinte(0.5, 0.31) > 90, 'zona: la goma borra solo por donde pasa');
  await pagina.click('#editar-deshacer');
  await lista();
  comprobar(await tinte(0.3, 0.93) > 30, 'zona: «Deshacer» devuelve lo borrado');
  await pagina.click('#editar-rehacer');
  await lista();
  await pincel('pintar');
  await pagina.evaluate(() => scrollTo(0, 0));
  await capturar(pagina, `${pref}-editar-zona-pincel`, tema, IMAGEN);

  if (await pagina.evaluate(() => navigator.maxTouchPoints > 0)) {
    const antes = await cuenta();
    await lapiz('mouseMoved', await sitio([0.1, 0.1]));
    await pagina.touchscreen.tap(...await sitio([0.1, 0.1]));
    comprobar(await tinte(0.1, 0.1) === 0 && await cuenta() === antes, 'zona: con el lápiz cerca, la palma no pinta');
  }

  // los ajustes: el tinte se quita para ver el resultado y la máscara se escribe antes
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.fill('#editar-zona-brillo', '700');
  await lista();
  const esperado = ['mask_from_channel -channel=0 -bitdepth=8 -filename=edicion-mascara.fit', 'curves 0,0 0.25,0.3175 0.5,0.59 0.75,0.8175 1,1 -mask', 'clear_mask'];
  comprobar((await comandos()).endsWith(esperado.join('\n')) && !(await cuenta()).includes('Mueve'), 'zona: el brillo, con máscara');
  igualTexto(await pagina.evaluate(() => SirilSimulado.lineas.slice(-5, -2)), esperado, 'zona: Siril recibe la máscara, el cambio y quitarla');
  comprobar(await tinte(0.5, 0.31) === 0, 'zona: al mover un ajuste se quita el tinte');
  await lapiz('mouseMoved', await sitio([0.5, 0.3]));
  comprobar(await tinte(0.5, 0.31) > 90, 'zona: al acercar el lápiz vuelve');
  await pagina.click('#editar-zona-controles [data-valor="fuera"]');
  await lista();
  comprobar((await comandos()).includes('edicion-mascara.fit -invert'), 'zona: «En el resto» invierte la máscara');
  await pincel('ver');
  comprobar(await pagina.isHidden('#editar-pincel'), 'zona: «Ver la foto» quita la capa');
  await pagina.evaluate(() => scrollTo(0, 0));
  await capturar(pagina, `${pref}-editar-zona`, tema, IMAGEN);

  // con los puntos del fondo, una capa cada vez
  await pagina.click('#editar-fondo-metodo [data-valor="mano"]');
  await lista();
  await pincel('pintar');
  const capas = async () => [await pagina.isVisible('#editar-puntos'), await pagina.isVisible('#editar-pincel')];
  const conPincel = await capas();
  await pagina.click('#editar-fondo-controles [data-valor="plano"]');
  await lista();
  igualTexto([conPincel, await capas()], [[false, true], [true, false]], 'zona y puntos del fondo: una sola capa a la vez');

  // al volver sigue ahí, y se puede borrar
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(() => { document.getElementById('editar-cuerpo').dataset.listo = 'no'; });
  await pagina.goBack();
  await lista();
  comprobar(await pagina.isHidden('#editar-pincel') && (await comandos()).includes('edicion-mascara.fit -invert'), 'zona: al volver sigue pintada');
  await pagina.click('[data-rol="zona-borrar"]');
  await lista();
  comprobar(!(await comandos()).includes('mask') && (await cuenta()).startsWith('Todavía no'), 'zona: borrar lo pintado');
  await cdp.detach();
  await pagina.goto(`${url}#/proyectos`);
  await pagina.evaluate(async ([r, t]) => { const a = await (await import('./almacen.js')).AlmacenOpfs.abrir(); await (t === null ? a.borrar(r) : a.escribir(r, t)); }, [archivo, guardada]);
}

/** La consola y el editor de scripts (H4), con el motor simulado; el de verdad, en test-consola-web. */
async function flujoConsola(pagina, pref, tema) {
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  await pagina.click('.proyecto a.abrir:has-text("Pléyades")');
  await pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades');
  await pagina.click('#ir-consola');
  const lista = () => pagina.waitForSelector('[data-vista="consola"][data-listo="si"]:not([hidden])');
  const quieto = () => pagina.waitForSelector('#consola-cancelar', { state: 'hidden' });
  const estados = () => pagina.$$eval('#consola-numeros span', (l) => l.map((x) => x.dataset.estado?.[0] ?? '-').join(''));
  await lista();
  comprobar(await pagina.$eval('#consola-carpeta', (e) => e.selectedOptions[0].textContent) === 'Pléyades' && await pagina.isDisabled('#consola-ejecutar') && await pagina.isHidden('#consola-borrar'),
    'consola: se abre en la carpeta del proyecto, sin nada que ejecutar');
  await capturar(pagina, `${pref}-consola-inicio`, tema);

  // una falta: no empieza, y se señala su línea
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  await pagina.fill('#consola-texto', '# Vista rápida\nload resultado\nautostrech\nsavejpg prueba 90');
  await pagina.click('#consola-ejecutar');
  comprobar(await pagina.textContent('#consola-problemas') === 'Línea 3: «autostrech» no es un comando de Siril. ¿Querías «autostretch»?' && await estados() === '--f-' &&
    await pagina.evaluate(() => SirilSimulado.lineas.length) === 0, 'consola: con una falta no se ejecuta nada');
  await capturar(pagina, `${pref}-consola-falta`, tema);

  // en marcha, y cancelar
  await pagina.fill('#consola-texto', '# Vista rápida\nload resultado\nautostretch\nsavejpg prueba 90');
  comprobar(await estados() === '----' && await pagina.isHidden('#consola-problemas'), 'consola: al escribir se quitan las marcas');
  comprobar(/^Guarda en JPG\. savejpg filename/.test(await pagina.textContent('#consola-ayuda')), 'consola: la ayuda del comando donde está el cursor');
  const pausa = pagina.evaluate(() => { SirilSimulado.lineas.length = 0; return SirilSimulado.pausarEn(/^autostretch/); });
  await pagina.click('#consola-ejecutar');
  await pausa;
  comprobar(await estados() === '-ha-' && await pagina.isVisible('#consola-cancelar') && await pagina.isDisabled('#consola-enviar') && await pagina.$eval('#consola-texto', (e) => e.readOnly) &&
    (await pagina.textContent('#consola-texto-progreso')).startsWith('Línea 3 · '), 'consola: en marcha, la línea actual, el progreso y Cancelar');
  await pagina.click('#consola-cancelar');
  await quieto();
  comprobar(await pagina.textContent('#consola-estado') === 'Cancelado en la línea 3.' && await pagina.isHidden('#consola-error'), 'consola: cancelar');

  await pagina.click('#consola-ejecutar');
  await pagina.waitForSelector('#consola-imagen:not([hidden])');
  await quieto();
  igualTexto(await pagina.evaluate(() => SirilSimulado.lineas.filter((l) => !/^(get -a|cd )/.test(l)).slice(-3)), ['load resultado', 'autostretch', 'savejpg prueba 90'], 'consola: lo que recibe Siril');
  comprobar(await estados() === '-hhh' && (await pagina.textContent('#consola-lista-archivos')).startsWith('prueba.jpg · ') && (await pagina.textContent('#consola-estado')).startsWith('Script terminado en '),
    'consola: terminado, con el archivo que escribió');

  // consola: sugerencias que se tocan, teclado e historial
  await pagina.click('#consola-linea');
  await pagina.keyboard.type('subs');
  await pagina.click('#consola-sugerencias button');
  await pagina.keyboard.type('-sm');
  igualTexto(await pagina.$$eval('#consola-sugerencias button', (l) => l.map((b) => b.textContent)), ['-smooth=', '-smoothness='], 'consola: sugiere las opciones del comando');
  await pagina.keyboard.press('Tab');
  comprobar(await pagina.inputValue('#consola-linea') === 'subsky -smooth' && (await pagina.textContent('#consola-ayuda-linea')).startsWith('Quita el gradiente del fondo. subsky {'), 'consola: Tab escribe lo común, y la ayuda dice el uso');
  await pagina.fill('#consola-linea', 'subsky 1');
  await pagina.keyboard.press('Enter');
  await quieto();
  await pagina.waitForFunction(() => document.getElementById('consola-form').dataset.hechos === '1');
  comprobar(await estados() === '-hhh' && await pagina.isVisible('#consola-imagen'), 'consola: un comando suelto no borra lo que dejó el script');
  await pagina.keyboard.press('ArrowUp');
  comprobar(await pagina.inputValue('#consola-linea') === 'subsky 1' && /siril> subsky 1\n/.test(await pagina.textContent('#consola-log')), 'consola: la flecha trae el comando de antes');
  await pagina.fill('#consola-linea', '');
  await pagina.keyboard.press('Tab');
  comprobar(await pagina.evaluate(() => document.activeElement.id) !== 'consola-linea', 'consola: sin sugerencias, Tab sale del campo');

  // guardar, abrir otro y volver al de antes
  await pagina.click('#consola-guardar');
  comprobar(await pagina.textContent('#consola-guardado') === 'Escribe un nombre para guardarlo.', 'consola: guardar pide un nombre');
  await pagina.fill('#consola-nombre', 'Vista rápida');
  await pagina.click('#consola-guardar');
  await pagina.waitForFunction(() => document.getElementById('consola-guardado').textContent === 'Guardado como «Vista rápida.ssf».');
  await pagina.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
  await capturar(pagina, `${pref}-consola`, tema, IMAGEN);
  await pagina.selectOption('#consola-abrir', 'proyecto');
  await pagina.waitForFunction(() => document.getElementById('consola-texto').value.includes('register '));
  comprobar(await pagina.isVisible('#consola-recuperar') && await pagina.isHidden('#consola-borrar'), 'consola: abre el script de «Procesar»');
  await pagina.click('#consola-recuperar');
  comprobar((await pagina.inputValue('#consola-texto')).startsWith('# Vista rápida') && await pagina.inputValue('#consola-nombre') === 'Vista rápida', 'consola: volver al texto de antes');
  await pagina.click('#consola-borrar');
  await pagina.waitForFunction(() => document.getElementById('consola-guardado').textContent.startsWith('Borrado «Vista rápida.ssf».'));

  // otra pantalla toma el motor: la consola suelta lo suyo antes
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; });
  const consola = pagina.url();
  const edicion = `proyectos/${consola.split('/').pop()}/edicion.json`;
  const leerEdicion = () => pagina.evaluate(async (r) => (await (await import('./almacen.js')).AlmacenOpfs.abrir()).leerTexto(r).catch(() => null), edicion);
  const guardada = await leerEdicion();
  await pagina.goto(consola.replace('#/consola/', '#/editar/'));   // con todo ya calculado, Editar no usaría el motor
  await pagina.reload();
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-previa[data-listo="si"]');
  await pagina.goto(consola);
  await lista();
  await pagina.fill('#consola-linea', 'load resultado');
  await pagina.press('#consola-linea', 'Enter');
  await pagina.waitForFunction(() => document.getElementById('consola-form').dataset.hechos === '1');
  await pagina.evaluate(() => { SirilSimulado.lineas.length = 0; document.getElementById('editar-previa').dataset.listo = 'no'; });
  await pagina.goto(consola.replace('#/consola/', '#/editar/'));
  await pagina.click('#editar-metodo [aria-pressed="false"]');
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-previa[data-listo="si"]');
  comprobar(await pagina.evaluate(() => SirilSimulado.lineas[0]) === 'close' && await pagina.evaluate(() => SirilSimulado.lineas.length) > 2, 'consola: al usar otra pantalla el motor, primero se cierra su imagen');
  for (let i = 0; i < 50 && await leerEdicion() === guardada; i++) await pagina.waitForTimeout(100);   // se guarda un momento después
  await pagina.goBack();
  await lista();
  // los ajustes de Editar, como estaban: las capturas que siguen parten de ellos
  await pagina.evaluate(async ([r, t]) => {
    const a = await (await import('./almacen.js')).AlmacenOpfs.abrir();
    await (t === null ? a.borrar(r) : a.escribir(r, t));
  }, [edicion, guardada]);
  comprobar(await leerEdicion() === guardada, 'consola: la prueba deja los ajustes de Editar como estaban');
  await pagina.evaluate(async (i) => {
    const a = await (await import('./almacen.js')).AlmacenOpfs.abrir();
    await a.borrar(`proyectos/${i}/prueba.jpg`);
    document.getElementById('consola-log').replaceChildren();
    for (const k of ['borrador', 'historial']) localStorage.removeItem(`siril-consola-${k}`);
  }, pagina.url().split('/').pop());
  await pagina.goto(`${url}#/proyectos`);
}

// ── Tamaños de ventana (H1): cada vista en DeX, tableta vertical y móvil apaisado ──
async function flujoTamanos(pagina, tema) {
  console.log('== tamaños de ventana (H1)');
  const antes = pagina.viewportSize();
  await pagina.goto(`${url}#/proyectos`);
  await listaLista(pagina);
  const id = await pagina.evaluate(() => [...document.querySelectorAll('.proyecto a.abrir')].find((a) => a.textContent.includes('Pléyades')).hash.split('/').pop());
  const listas = {
    proyectos: () => listaLista(pagina),
    proyecto: () => pagina.waitForFunction(() => document.getElementById('proyecto-nombre').textContent === 'Pléyades' && document.querySelector('.miniatura')),
    procesar: () => pagina.waitForFunction(() => document.getElementById('procesar-nombre').textContent === 'Pléyades'),
    visor: () => pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]'),
    editar: () => pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-previa[data-listo="si"]'),
    astrometria: () => pagina.waitForFunction(() => document.getElementById('astrometria-nombre').textContent === 'Pléyades'),
    exportar: () => pagina.waitForFunction(() => document.getElementById('exportar-nombre').textContent === 'Pléyades'),
    consola: () => pagina.waitForSelector('[data-vista="consola"][data-listo="si"]:not([hidden])'),
    acerca: () => pagina.waitForSelector('.vista:not([hidden]) .licencia'),
    apilar: async () => {}, ajustes: () => pagina.waitForFunction(() => !document.querySelector('.vista:not([hidden]) [data-mirando]')),
  };
  // rectángulo de un elemento en la ventana
  const caja = (sel) => pagina.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
  const cdp = await pagina.context().newCDPSession(pagina);
  for (const [nombre, [width, height, pliegue]] of Object.entries(TAMANOS)) {
    await pagina.setViewportSize({ width, height });
    // el pliegue simulado: postura «folded» y la ventana en dos segmentos, como a medio abrir. Las
    // capturas de Playwright lo quitan: se pone en cada vista y se captura por CDP.
    const plegar = async () => {
      const [orientation, offset, maskLength] = pliegue;
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false,
        displayFeature: { orientation, offset, maskLength }, devicePosture: { type: 'folded' } });
      const n = await pagina.evaluate(() => [matchMedia('(horizontal-viewport-segments: 2)').matches, matchMedia('(vertical-viewport-segments: 2)').matches]);
      if (`${n}` !== `${[orientation === 'vertical', orientation === 'horizontal']}`) comprobar(false, `${nombre}: el navegador ve el pliegue (${n})`);
    };
    const foto = pliegue && (async () => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const libro = pliegue?.[0] === 'vertical', mesa = pliegue?.[0] === 'horizontal';
    const [finA, inicioB] = pliegue ? [pliegue[1], pliegue[1] + pliegue[2]] : [0, 0];
    const paneles = libro || width >= 840 || (width >= 780 && width > height);
    const cruzan = [];
    const seSale = [];
    for (const [v, lista] of Object.entries(listas)) {
      await pagina.goto(`${url}#/${v}${['proyectos', 'apilar', 'ajustes', 'acerca'].includes(v) ? '' : `/${id}`}`);
      await pagina.waitForSelector(`.vista[data-vista="${v}"]:not([hidden])`, { state: 'attached' });   // en mesa mide 0: su contenido es fijo
      if (pliegue) await plegar();
      await lista();
      await fotogramas(pagina);
      // nada se sale de la ventana por la derecha, ni de su tarjeta. Se mira dos veces: con la letra
      // de este equipo y con una muy ancha (la misma aquí y en CI), porque cada teléfono trae la suya
      for (const ancha of [true, false]) {
        const fuera = [], cruce = [];
        const estilo = ancha && await pagina.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: .03em !important; }' });
        if (ancha) await fotogramas(pagina);
        fuera.push(...await pagina.evaluate((x) => {
          const mal = document.documentElement.scrollWidth > innerWidth ? [`${x}: la página mide ${document.documentElement.scrollWidth}: ${
            [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 0.5).slice(0, 5).map((e) => e.id || `${e.tagName}.${e.className}`).join(', ')}`] : [];
          for (const tarjeta of document.querySelectorAll('.vista:not([hidden]) .tarjeta')) {
            const borde = tarjeta.getBoundingClientRect().right;
            for (const e of tarjeta.querySelectorAll('button, a, input, select, textarea, h2, p, label, output, li')) {
              if (!e.checkVisibility() || e.closest('.zona, pre, details:not([open])')) continue;
              if (e.getBoundingClientRect().right > borde + 1) mal.push(`${x}: ${e.id || e.textContent.trim().slice(0, 30)}`);
            }
          }
          return mal;
        }, v));
        // en libro, ningún control ni texto cruza el pliegue en ninguna pantalla; en mesa, en Editar y el visor
        if (libro || (mesa && ['editar', 'visor'].includes(v))) {
          cruce.push(...await pagina.evaluate(([x, vertical, a, b]) => [...document.querySelectorAll('.cabecera :is(h1, a, button, .chip), .vista:not([hidden]) :is(button, a, input, select, textarea, output, label, p, li, img, h2, h3, svg, #visor-marco, dt, dd)')]
            .filter((e) => {
              if (!e.checkVisibility() || e.closest('details:not([open])') || (e.closest('#visor-marco') && e.id !== 'visor-marco')) return false;
              const r = e.getBoundingClientRect();
              if (!r.width || (!vertical && e.closest('.panel-edicion'))) return false;   // el panel tiene su desplazamiento
              return vertical ? r.left < a - 0.5 && r.right > a + 0.5 || r.left < b - 0.5 && r.right > b + 0.5 : r.top < a - 0.5 && r.bottom > a + 0.5 || r.top < b - 0.5 && r.bottom > b + 0.5;
            }).map((e) => `${x}: ${e.id || `${e.tagName} ${e.textContent.trim().slice(0, 30)}`}`), [v, libro, finA, inicioB]));
        }
        if (estilo) { await estilo.evaluate((e) => e.remove()); await fotogramas(pagina); }
        seSale.push(...fuera.map((x) => (ancha ? `${x} (letra ancha)` : x)));
        cruzan.push(...cruce.map((x) => (ancha ? `${x} (letra ancha)` : x)));
      }
      if (v === 'proyecto') {
        const [tomas, importar] = [await caja('#seccion-tomas'), await caja('#zona-importar')];
        comprobar(paneles ? tomas.l > importar.r && importar.b < height * 1.6 : tomas.b < importar.t, `${nombre}: proyecto ${paneles ? 'en dos paneles' : 'en una columna'}`);
      }
      if (v === 'procesar' && paneles) {
        // con resultado, a la derecha y más ancho que las opciones
        const [opciones, pasos, res] = [await caja('#procesar-opciones'), await caja('#procesar-pasos'), await caja('#procesar-resultado')];
        comprobar(res.w ? res.l > pasos.r && res.w > pasos.w : pasos.l > opciones.r, `${nombre}: procesar en dos paneles${res.w ? ', con el resultado en el grande' : ''}`);
      }
      if (v === 'visor') {
        const [marco, barra] = [await caja('#visor-marco'), await caja('.visor-barra')];
        const parte = marco.w * marco.h / (width * height);
        comprobar(barra.b <= height && marco.t >= 0 && parte > (libro ? 0.35 : mesa ? 0.49 : width < 400 ? 0.35 : width < 700 ? 0.4 : height < 500 ? 0.45 : height < 750 ? 0.45 : 0.5) &&
          (!libro || marco.r <= finA && barra.l >= inicioB) && (!mesa || marco.b <= finA && barra.t >= inicioB),
          `${nombre}: visor con la imagen (${Math.round(parte * 100)} % de la ventana) y los botones sin desplazar`);
        // el texto que no cabe en su botón se pisa con el de al lado
        const apretados = await pagina.$$eval('.visor-barra button, .visor-capas button, .visor-acciones .boton', (l) => l.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent));
        comprobar(!apretados.length, `${nombre}: los botones del visor con su texto entero${apretados.length ? `: ${apretados.join(', ')}` : ''}`);
      }
      if (v === 'editar') {
        // con el último control a la vista, la vista previa sigue entera (y al lado, con paneles)
        await pagina.evaluate(() => document.querySelector('#editar-curvas-controles .deslizador:last-of-type, #editar-curvas-controles .deslizador').scrollIntoView({ block: 'center' }));
        // en una columna, justo debajo de la tarjeta fija
        if (!paneles) await pagina.evaluate(() => scrollBy(0, document.querySelector('#editar-curvas-controles .deslizador').getBoundingClientRect().top - document.querySelector('.fija-edicion').getBoundingClientRect().bottom - 20));
        // a un múltiplo de 16 px: al final de la página la posición baila 1 px de una vez a otra
        await pagina.evaluate(() => scrollTo(0, Math.round((scrollY - 8) / 16) * 16));
        await fotogramas(pagina);
        const [previa, control, aplicar, deshacer] = [await caja('#editar-previa'), await caja('#editar-curvas-controles .deslizador'), await caja('#editar-aplicar'), await caja('#editar-deshacer')];
        comprobar(previa.t >= 0 && previa.b <= height && deshacer.b <= height && control.t >= 0 && control.b <= height && (mesa ? previa.b <= finA && deshacer.t >= inicioB && control.t >= inicioB && previa.h > finA * 0.7
          : paneles ? control.l > previa.r && (!libro || previa.r <= finA && control.l >= inicioB) : control.t > previa.b),
          `${nombre}: Editar con la vista previa (${Math.round(previa.w)}×${Math.round(previa.h)}) y los controles a la vez, ${mesa ? 'cada uno en su mitad' : paneles ? 'al lado' : 'debajo'}`);
        if (paneles && !mesa && height >= 700 && (libro || width >= 840)) comprobar(aplicar.t >= 0 && aplicar.b <= height, `${nombre}: «Aplicar» siempre a la vista`);
      }
      if ((nombre !== 'dex-ventana' && ['editar', 'visor'].includes(v)) || (nombre === 'dex' && ['proyecto', 'procesar', 'ajustes', 'astrometria', 'consola', 'acerca'].includes(v)) || (nombre === 'dex-ventana' && v === 'editar') || (nombre === 'fold-libro' && ['proyectos', 'proyecto', 'procesar', 'ajustes'].includes(v))) {
        await capturar(pagina, `${nombre}-${tema}-${v}`, tema, { ...IMAGEN, entera: false, foto });
      }
    }
    comprobar(!seSale.length, `${nombre} (${width}×${height}): nada se sale en las ${Object.keys(listas).length} vistas${seSale.length ? `: ${[...new Set(seSale)].slice(0, 12).join(' | ')}` : ''}`);
    if (pliegue) {
      comprobar(!cruzan.length, `${nombre}: nada cruza el pliegue${cruzan.length ? `: ${[...new Set(cruzan)].slice(0, 8).join(' | ')}` : ''}`);
      await cdp.send('Emulation.clearDeviceMetricsOverride');
    }
  }
  await cdp.detach();
  await pagina.setViewportSize(antes);
}

let errores = [];   // de JavaScript en la página; también se muestran si la prueba se corta
try {
  for (const [vista, { temas = TEMAS, ...opciones }] of Object.entries(VISTAS)) {
    for (const tema of temas) {
      if (process.env.SOLO && process.env.SOLO !== `${vista}-${tema}`) continue;
      console.log(`== ${vista} · ${tema}`);
      const ctx = await navegador.newContext({ ...opciones, deviceScaleFactor: 1, locale: 'es-ES',
        permissions: ['clipboard-read', 'clipboard-write'],   // «Copiar datos para un informe» (E16)
        timezoneId: 'Europe/Madrid', colorScheme: 'dark', reducedMotion: 'reduce' });
      await ctx.addInitScript(simulado);
      // fecha fija (la de los proyectos creados en la prueba); los temporizadores siguen, pero solo si
      // va antes que performance.now = 0: al revés, setTimeout no se dispara nunca (H2)
      await ctx.clock.setFixedTime(new Date('2026-12-14T21:30:00+01:00'));
      // reloj parado: el tiempo del apilado sale siempre "0.0 s" en las capturas
      await ctx.addInitScript(() => { performance.now = () => 0; });
      await ctx.addInitScript((t) => localStorage.setItem('siril-tema', t), tema);
      // RAM del dispositivo fija (E14: límite automático de memoria del motor = 2048 MB)
      await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 }));
      const pagina = await ctx.newPage();
      errores = [];
      pagina.on('pageerror', (e) => errores.push(process.env.PILA ? e.stack : e.message));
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

      // cancelar cuando la alineación ya acababa (Siril responde ok): tampoco se sigue
      const casi = pagina.evaluate(() => { SirilSimulado.cancelarTarde(); SirilSimulado.lineas.length = 0; return SirilSimulado.pausarEn(/^register/); });
      await pagina.click('#apilar');
      await casi;
      await pagina.click('#cancelar');
      await pagina.waitForSelector('#apilar:not([disabled])');
      comprobar(await pagina.textContent('#aviso') === 'Apilado cancelado.' && await pagina.isHidden('#resultado') &&
        await pagina.evaluate(() => /^register/.test(SirilSimulado.lineas.at(-1))), 'apilar: cancelar justo al acabar un paso también para');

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
      await flujoVisor(pagina, pref, tema, Boolean(opciones.hasTouch));
      await flujoEdicion(pagina, pref, tema);
      await flujoExportar(pagina, pref, tema);
      await flujoAjustes(pagina, pref, tema);
      await flujoAcerca(pagina, pref, tema);
      await flujoCatalogos(pagina, pref, tema);
      await flujoAstrometria(pagina, pref, tema);
      // antes que los estados: «motor detenido» deja Pléyades sin resultado
      if (pref === 'movil-oscuro') await flujoIngles(pagina, pref, tema);
      if (pref === 'escritorio-oscuro') await flujoTamanos(pagina, tema);
      await flujoConsola(pagina, pref, tema);   // recarga la página: detrás de los tamaños, que enseñan «Deshacer» activo
      await flujoPuntos(pagina, pref, tema);
      await flujoZona(pagina, pref, tema);
      await flujoEstados(pagina, pref, tema);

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
  if (errores.length) console.log(`  errores de JavaScript: ${errores.join(' | ')}`);
  // cómo estaba la página al cortarse: lo que se leía y una captura
  for (const p of navegador.contexts().flatMap((c) => c.pages())) {
    const png = path.join(salida, '..', `corte-${process.env.SOLO ?? 'todas'}.png`);
    await p.screenshot({ path: png, timeout: 5000 }).catch(() => {});
    console.log(`  la página al cortarse (${png}): ${await p.evaluate(() => `${location.hash} · ${document.querySelector('.vista:not([hidden])')?.innerText.replace(/\s+/g, ' ').slice(0, 1500)}`).catch((x) => x.message)}`);
  }
  fallos++;
} finally {
  await navegador.close();
}
console.log(fallos ? `${fallos} fallo(s)` : 'Capturas OK');
process.exit(fallos ? 1 : 0);
