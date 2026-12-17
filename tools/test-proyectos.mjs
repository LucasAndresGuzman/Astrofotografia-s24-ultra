// test-proyectos.mjs — pruebas unitarias del repositorio de proyectos (E2), del clasificador
// de tomas (E4), de las miniaturas (E5), del generador de scripts de Siril (E6) y del
// encuadre del visor (E9) y de los comandos de edición (E10).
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

const clasificar = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/clasificar.prueba.js')));
const n = informe('Node · AlmacenMemoria', await ejecutar(() => new AlmacenMemoria()));
const nc = informe('Node · clasificador (E4)', await clasificar.ejecutar());
const miniaturas = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/miniaturas.prueba.js')));
const nm = informe('Node · miniaturas (E5)', await miniaturas.ejecutar());
const scripts = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/script-siril.prueba.js')));
const ns = informe('Node · scripts de Siril (E6)', await scripts.ejecutar());
const encuadre = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/encuadre.prueba.js')));
const ne = informe('Node · encuadre del visor (E9)', await encuadre.ejecutar());
const edicion = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/edicion.prueba.js')));
const nd = informe('Node · comandos de edición (E10-E11)', await edicion.ejecutar());
const exportar = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/exportar.prueba.js')));
const nx = informe('Node · comandos de exportar (E12)', await exportar.ejecutar());
const ajustes = await import(pathToFileURL(path.join(RAIZ, 'web/pruebas/ajustes.prueba.js')));
const na = informe('Node · ajustes de procesado (E13)', await ajustes.ejecutar());

const base = process.argv[2];
if (base) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const navegador = await chromium.launch();
  try {
    const pagina = await (await navegador.newContext()).newPage();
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
    const mc = informe('Chromium · clasificador (E4)', await pagina.evaluate(async () =>
      (await import('/pruebas/clasificar.prueba.js')).ejecutar()));
    if (mc !== nc) { console.log(`  FALLO distinto número de casos del clasificador (${mc} frente a ${nc})`); fallos++; }
    const mm = informe('Chromium · miniaturas (E5)', await pagina.evaluate(async () =>
      (await import('/pruebas/miniaturas.prueba.js')).ejecutar()));
    if (mm !== nm) { console.log(`  FALLO distinto número de casos de miniaturas (${mm} frente a ${nm})`); fallos++; }
    const ms = informe('Chromium · scripts de Siril (E6)', await pagina.evaluate(async () =>
      (await import('/pruebas/script-siril.prueba.js')).ejecutar()));
    if (ms !== ns) { console.log(`  FALLO distinto número de casos de scripts (${ms} frente a ${ns})`); fallos++; }
    const me = informe('Chromium · encuadre del visor (E9)', await pagina.evaluate(async () =>
      (await import('/pruebas/encuadre.prueba.js')).ejecutar()));
    if (me !== ne) { console.log(`  FALLO distinto número de casos del encuadre (${me} frente a ${ne})`); fallos++; }
    const md = informe('Chromium · comandos de edición (E10-E11)', await pagina.evaluate(async () =>
      (await import('/pruebas/edicion.prueba.js')).ejecutar()));
    if (md !== nd) { console.log(`  FALLO distinto número de casos de edición (${md} frente a ${nd})`); fallos++; }
    const mx = informe('Chromium · comandos de exportar (E12)', await pagina.evaluate(async () =>
      (await import('/pruebas/exportar.prueba.js')).ejecutar()));
    if (mx !== nx) { console.log(`  FALLO distinto número de casos de exportar (${mx} frente a ${nx})`); fallos++; }
    const ma = informe('Chromium · ajustes de procesado (E13)', await pagina.evaluate(async () =>
      (await import('/pruebas/ajustes.prueba.js')).ejecutar()));
    if (ma !== na) { console.log(`  FALLO distinto número de casos de ajustes (${ma} frente a ${na})`); fallos++; }
    if (m !== n) { console.log(`  FALLO distinto número de casos (${m} frente a ${n})`); fallos++; }
    if (errores.length) { console.log(`  FALLO errores en la página: ${errores.join(' | ')}`); fallos++; }
  } finally {
    await navegador.close();
  }
}
console.log(fallos ? `${fallos} fallo(s)` : `Proyectos OK (${n} casos${base ? ' × 2 almacenes' : ''}, clasificador ${nc}${base ? ' × 2' : ''}, miniaturas ${nm}${base ? ' × 2' : ''}, scripts de Siril ${ns}${base ? ' × 2' : ''}, encuadre ${ne}${base ? ' × 2' : ''}, edición ${nd}${base ? ' × 2' : ''}, exportar ${nx}${base ? ' × 2' : ''}, ajustes ${na}${base ? ' × 2' : ''})`);
process.exit(fallos ? 1 : 0);
