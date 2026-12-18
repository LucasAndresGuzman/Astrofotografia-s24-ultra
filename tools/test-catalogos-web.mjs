// Prueba G1 en Chromium: descargar los catálogos al OPFS con web/app/catalogos.js,
// comprobarlos y que el motor wasm real los use para «conesearch» sin conexión.
//   node tools/test-catalogos-web.mjs URL CARPETA      (lo lanza tools/test-catalogos-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const [url, carpeta] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};

const navegador = await chromium.launch();
try {
  const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  // cualquier página del mismo origen sirve (el servidor pone COOP/COEP en todo)
  await pagina.goto(`${url}/catalogos/indice.json`);
  ok(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (hilos del motor)');

  console.log('== descargar');
  const d = await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const c = await import('/app/catalogos.js');
    const al = await AlmacenOpfs.abrir();
    await c.borrarCatalogos(al);
    const antes = await c.estadoCatalogos(al);
    let avisos = 0, ultimo = null;
    const t0 = performance.now();
    const marca = await c.descargarCatalogos({ almacen: al, base: '/catalogos/',
      alProgreso: (p) => { avisos++; ultimo = p; } });
    const ms = performance.now() - t0;
    const t1 = performance.now();
    await c.verificarCatalogos(al, marca);
    const msVerificar = performance.now() - t1;
    return { antes, despues: await c.estadoCatalogos(al), ms, msVerificar, avisos, ultimo, marca,
      lista: await al.listar('catalogos') };
  });
  ok(d.antes.instalados === false && d.antes.motivo === 'no', 'antes: no instalados');
  ok(d.despues.instalados && d.despues.archivos.join() === 'namedstars.dat,unnamedstars.dat,deepstars.dat',
    'descargados y comprobados (SHA-256)', `${Math.round(d.despues.bytes / 2 ** 20)} MB en ${(d.ms / 1000).toFixed(1)} s`);
  ok(d.ultimo.hecho === d.ultimo.total && d.avisos > 10, 'progreso hasta el final',
    `${d.avisos} avisos, ${Math.round(d.ultimo.total / 2 ** 20)} MB comprimidos`);
  ok(d.lista.map((x) => x.nombre).join() === 'deepstars.dat,instalado.json,namedstars.dat,unnamedstars.dat',
    'en OPFS: los tres y la marca');
  ok(true, 'releer y comprobar lo guardado', `${(d.msVerificar / 1000).toFixed(1)} s`);

  console.log('== Siril los usa sin conexión');
  const fits = fs.readFileSync(path.join(carpeta, 'wcs.fit')).toString('base64');
  const conesearch = (conCatalogos) => pagina.evaluate(async ([b64, marca, con]) => {
    const { MotorSiril } = await import('/motor/siril.js');
    const { comandosCatalogos } = await import('/app/catalogos.js');
    const motor = await MotorSiril.crear({ almacenamiento: 'opfs' });
    try {
      await motor.escribir('wcs.fit', Uint8Array.from(atob(b64), (x) => x.charCodeAt(0)));
      // -out con ruta absoluta: Siril abre el CSV con GIO, que completa las rutas relativas con
      // getcwd(), y en wasm getcwd() pierde el punto de montaje (/opfs) (ver docs/notas/g1-catalogos.md)
      const lineas = [...(con ? comandosCatalogos(marca) : []), 'load wcs', `conesearch 9 -out=${motor.carpeta}/estrellas.csv`];
      const r = await motor.script(lineas.join('\n'));
      const registro = r.comandos?.flatMap((x) => (x.registro ?? []).map((y) => y.texto ?? y)) ?? [];
      let csv = null;
      try { csv = new TextDecoder().decode(await motor.leer('estrellas.csv')); } catch { /* no hay */ }
      return { estado: r.estado, registro, csv };
    } finally {
      motor.cerrar();
    }
  }, [fits, d.marca, conCatalogos]);

  const t0 = Date.now();
  const r = await conesearch(true);
  const filas = (r.csv ?? '').trim().split('\n');
  const encontrados = r.registro.find((x) => /objects found/.test(x)) ?? '';
  ok(r.estado === 'ok', 'conesearch con los catálogos', `${Date.now() - t0} ms`);
  ok(/307 objects found .*Tycho-2/.test(encontrados), 'las mismas 307 estrellas que siril-cli', encontrados.trim());
  ok(filas[0] === 'ra,dec,pmra,pmdec,mag,bmag' && filas[1]?.startsWith('56.871105,24.105240,') && filas.length === 308,
    'la primera, Alcyone (η Tau, mag 2,88)', filas[1]);
  if (r.estado !== 'ok' || filas.length < 2) console.log(r.registro.slice(-10).join('\n'));

  const s = await conesearch(false);
  const filasSin = (s.csv ?? '').trim().split('\n').length;
  ok(s.estado !== 'ok' || filasSin < 2, 'contraprueba: sin los catálogos no hay estrellas',
    (s.registro.find((x) => /remote|server|catalog/i.test(x)) ?? s.estado).trim().slice(0, 90));

  fs.writeFileSync(path.join(carpeta, 'informe.json'), JSON.stringify({
    descarga: { ms: Math.round(d.ms), msVerificar: Math.round(d.msVerificar), bytes: d.despues.bytes },
    conesearch: encontrados.trim(), primeras: filas.slice(0, 4),
  }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
