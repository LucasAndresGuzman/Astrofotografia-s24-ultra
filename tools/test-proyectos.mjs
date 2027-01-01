// test-proyectos.mjs — pruebas unitarias del repositorio de proyectos (E2), del clasificador
// de tomas (E4), de las miniaturas (E5), del generador de scripts de Siril (E6) y del
// encuadre del visor (E9), de la edición y la exportación (E10-E12), de los ajustes (E13-E14)
// y de la explicación de fallos (E15).
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-proyectos.sh): node tools/test-proyectos.mjs [URL_BASE]
//   Corre web/pruebas/proyectos.prueba.js en Node con AlmacenMemoria y, con URL_BASE (donde
//   se sirven /app/ y /pruebas/), en Chromium con AlmacenOpfs, el OPFS real. Sale con 1 si
//   falla algún caso.
import { createRequire } from 'module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ejecutar } = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/proyectos.prueba.js')));
const { AlmacenMemoria } = await import(pathToFileURL(path.join(RAIZ, 'web/app/almacen.js')));

let fallos = 0;
function informe(titulo, r) {
  console.log(`== ${titulo}`);
  for (const c of r) console.log(c.ok ? `  OK    ${c.nombre}` : `  FALLO ${c.nombre}: ${c.error}`);
  fallos += r.filter((c) => !c.ok).length;
  return r.length;
}

const n = informe('Node · AlmacenMemoria', await ejecutar(() => new AlmacenMemoria()));
// los demás módulos: [nombre en el resumen, título, archivo de web/pruebas/]
const MODULOS = [
  ['clasificador', 'clasificador (E4)', 'clasificar.prueba.js'],
  ['miniaturas', 'miniaturas (E5)', 'miniaturas.prueba.js'],
  ['scripts de Siril', 'scripts de Siril (E6)', 'script-siril.prueba.js'],
  ['opciones de apilado', 'opciones de apilado (E18a)', 'apilado.prueba.js'],
  ['fotos fuera del apilado', 'fotos fuera del apilado (E18b)', 'fuera.prueba.js'],
  ['encuadre', 'encuadre del visor (E9)', 'encuadre.prueba.js'],
  ['edición', 'comandos de edición (E10-E11)', 'edicion.prueba.js'],
  ['puntos del fondo', 'puntos del fondo (H3)', 'puntos-fondo.prueba.js'],
  ['zona pintada', 'zona pintada (H3b)', 'mascara.prueba.js'],
  ['exportar', 'comandos de exportar (E12)', 'exportar.prueba.js'],
  ['ajustes', 'ajustes de procesado (E13-E14)', 'ajustes.prueba.js'],
  ['errores', 'explicación de fallos (E15)', 'errores.prueba.js'],
  ['textos', 'textos en español e inglés (E15)', 'textos.prueba.js'],
  ['informe', 'datos para un informe (E16)', 'informe.prueba.js'],
  ['catálogos', 'catálogos de estrellas y SHA-256 (G1)', 'catalogos.prueba.js'],
  ['astrometría', 'astrometría: escala, plan de Siril y WCS (G2)', 'astrometria.prueba.js'],
  ['objetos', 'objetos del cielo y cámara del EXIF (G2b)', 'objetos.prueba.js'],
  ['anotaciones', 'anotaciones de la astrometría (G2c)', 'anotaciones.prueba.js'],
  ['color', 'color fotométrico (G3)', 'color.prueba.js'],
  ['deconvolución', 'deconvolución (G4)', 'deconvolucion.prueba.js'],
  ['ruido', 'ruido (G5)', 'ruido.prueba.js'],
  ['historial', 'historial para deshacer (G6)', 'historial.prueba.js'],
  ['consola', 'consola y scripts (H4)', 'consola.prueba.js'],
  ['velocidad', 'medir los hilos (H5b)', 'velocidad.prueba.js'],
  ['copia', 'copia de un proyecto (E18d)', 'copia.prueba.js'],
];
const enNode = [];
for (const [, titulo, archivo] of MODULOS) {
  const m = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas', archivo)));
  enNode.push(informe(`Node · ${titulo}`, await m.ejecutar()));
}

const base = process.argv[2];
if (base) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const navegador = await chromium.launch();
  try {
    // en español, como en Node: las pruebas miran textos en español (el inglés, en textos.prueba.js)
    const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
    const errores = [];
    pagina.on('pageerror', (e) => errores.push(e.message));
    await pagina.goto(`${base}/pruebas/proyectos.prueba.js`);
    const r = await pagina.evaluate(async () => {
      const { ejecutar } = await import('/pruebas/proyectos.prueba.js');
      const { AlmacenOpfs } = await import('/app/almacen.js');
      const raiz = await navigator.storage.getDirectory();
      let i = 0;
      // cada caso en una carpeta propia y vacía del OPFS
      return ejecutar(async () => new AlmacenOpfs(await raiz.getDirectoryHandle(`prueba-${++i}`, { create: true })));
    });
    const m = informe('Chromium · AlmacenOpfs (OPFS real)', r);
    for (const [k, [nombre, titulo, archivo]] of MODULOS.entries()) {
      const c = informe(`Chromium · ${titulo}`, await pagina.evaluate(async (a) => (await import(`/pruebas/${a}`)).ejecutar(), archivo));
      if (c !== enNode[k]) { console.log(`  FALLO distinto número de casos de ${nombre} (${c} frente a ${enNode[k]})`); fallos++; }
    }
    // una escritura que falla no deja un archivo vacío, aunque el navegador lo tenga bloqueado
    // un instante tras abort() y el primer borrado no pueda ser (H2)
    const resto = await pagina.evaluate(async () => {
      const { AlmacenOpfs } = await import('/app/almacen.js');
      const a = new AlmacenOpfs(await (await navigator.storage.getDirectory()).getDirectoryHandle('prueba-bloqueo', { create: true }));
      const { write } = FileSystemWritableFileStream.prototype, { removeEntry } = FileSystemDirectoryHandle.prototype;
      let bloqueos = 2, error = null;
      FileSystemWritableFileStream.prototype.write = () => Promise.reject(new DOMException('sin espacio', 'QuotaExceededError'));
      FileSystemDirectoryHandle.prototype.removeEntry = function (...x) {
        return bloqueos-- > 0 ? Promise.reject(new DOMException('bloqueado', 'NoModificationAllowedError')) : removeEntry.apply(this, x);
      };
      try { await a.escribir('lights/a.fit', new Blob(['x'])); } catch (e) { error = e.name; }
      FileSystemWritableFileStream.prototype.write = write;
      FileSystemDirectoryHandle.prototype.removeEntry = removeEntry;
      return [error, (await a.listar('lights')).length];
    });
    const limpio = `${resto}` === 'QuotaExceededError,0';
    console.log(`  ${limpio ? 'OK   ' : 'FALLO'} OPFS: una copia fallida no deja un archivo vacío${limpio ? '' : ` (${resto})`}`);
    if (!limpio) fallos++;
    if (m !== n) { console.log(`  FALLO distinto número de casos (${m} frente a ${n})`); fallos++; }
    if (errores.length) { console.log(`  FALLO errores en la página: ${errores.join(' | ')}`); fallos++; }
  } finally {
    await navegador.close();
  }
}
const veces = base ? ' × 2' : '';
console.log(fallos ? `${fallos} fallo(s)` : `Proyectos OK (${n} casos${base ? ' × 2 almacenes' : ''}, ` +
  MODULOS.map(([nombre], k) => `${nombre} ${enNode[k]}${veces}`).join(', ') + ')');
process.exit(fallos ? 1 : 0);
