// test-consola-web.mjs — la consola y el editor de scripts (H4) con el motor wasm real.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-consola-web.sh): node tools/test-consola-web.mjs URL CARPETA_LUCES SALIDA
//   Deja en SALIDA a-mano.ssf (el script tecleado) y web.fit (lo que apiló), para compararlos con
//   siril-cli. Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, luces, salida] = process.argv.slice(2);

const SCRIPT = `requires 1.4.0
# apilado escrito a mano
cd lights
convert luz -out=../process
cd ../process
register luz
stack r_luz rej 3 3 -norm=addscale -output_norm -32b -out=../resultado

cd ..
load resultado
autostretch
savejpg prueba 90`;

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-consola-'));
const ctx = await chromium.launchPersistentContext(perfil, { locale: 'es-ES', viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const pagina = await ctx.newPage();
pagina.setDefaultTimeout(60_000);
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
let rc = 0;
try {
  await pagina.goto(`${url}#/proyectos`);
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  const tomas = fs.readdirSync(luces).sort().map((n) => [n, fs.readFileSync(path.join(luces, n)).toString('base64')]);
  const id = await pagina.evaluate(async (lista) => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const repo = new Proyectos(await AlmacenOpfs.abrir());
    const p = await repo.crear('A mano');
    await repo.añadirTomas(p.id, 'lights', lista.map(([n, b]) => new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], n)));
    return p.id;
  }, tomas);
  const lista = () => pagina.waitForSelector('[data-vista="consola"][data-listo="si"]:not([hidden])');
  const abrir = async () => { await pagina.goto(`${url}#/consola/${id}`); await lista(); };
  const quieto = () => pagina.waitForSelector('#consola-cancelar', { state: 'hidden' });
  const log = () => pagina.textContent('#consola-log');
  const escribirScript = async (x) => { await pagina.fill('#consola-texto', ''); await pagina.click('#consola-texto'); await pagina.keyboard.type(x); };
  const intro = async () => {
    const n = await pagina.$eval('#consola-form', (f) => Number(f.dataset.hechos ?? 0));
    await pagina.press('#consola-linea', 'Enter');
    await pagina.waitForFunction((k) => Number(document.getElementById('consola-form').dataset.hechos ?? 0) > k, n);
  };
  const orden = async (x) => {
    await pagina.evaluate(() => document.getElementById('consola-log').replaceChildren());
    await pagina.fill('#consola-linea', x);
    await intro();
    return log();
  };
  const ajustes = () => pagina.evaluate(async () => {
    const { motorActual } = await import('./motor-compartido.js');
    const m = motorActual();
    const r = (await m.ejecutar('get -a')).registro.map((e) => e.texto.trim()).filter((x) => / =/.test(x) && !x.startsWith('core.wd'));
    return JSON.stringify([r, (await m.memoria()).hilos]);
  });
  const deFabrica = await ajustes();

  console.log('== un script escrito a mano');
  await abrir();
  await escribirScript(SCRIPT.replace('register luz', 'registre luz'));
  await pagina.keyboard.press('Control+Enter');
  await pagina.waitForSelector('#consola-problemas:not([hidden])');
  comprobar((await pagina.textContent('#consola-problemas')) === 'Línea 6: «registre» no es un comando de Siril. ¿Querías «register»?' && (await log()) === '',
    'con una falta no empieza, y dice dónde está');
  await escribirScript(SCRIPT);
  await pagina.keyboard.press('Control+Enter');
  await pagina.waitForSelector('#consola-estado:not([hidden]), #consola-error:not([hidden])');
  if (await pagina.isVisible('#consola-error')) throw new Error(`FALLO: ${await pagina.innerText('#consola-error')}\n${(await log()).slice(-1500)}`);
  comprobar(/^Script terminado en /.test(await pagina.textContent('#consola-estado')), await pagina.textContent('#consola-estado'));
  comprobar((await pagina.$$eval('#consola-numeros span', (l) => l.map((x) => x.dataset.estado?.[0] ?? '-').join(''))) === 'h-hhhhh-hhhh', 'las líneas ejecutadas quedan marcadas');
  comprobar(/Total: 0 failed, 8 registered/.test(await log()), 'la consola enseña lo que contesta Siril');
  const escritos = await pagina.$$eval('#consola-lista-archivos button', (l) => l.map((x) => x.textContent));
  comprobar(escritos.includes('resultado.fit') && escritos.includes('prueba.jpg') && await pagina.$eval('#consola-imagen', (i) => !i.hidden && i.naturalWidth > 200),
    `archivos que escribió: ${escritos.join(', ')}, con la imagen a la vista`);
  const [bajada] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#consola-lista-archivos button:text-is("resultado.fit")')]);
  await bajada.saveAs(path.join(salida, 'web.fit'));
  fs.writeFileSync(path.join(salida, 'a-mano.ssf'), `${await pagina.inputValue('#consola-texto')}\n`);
  comprobar(fs.readFileSync(path.join(salida, 'a-mano.ssf'), 'utf8') === `${SCRIPT}\n`, 'el editor guarda el texto tal cual se tecleó');
  await pagina.screenshot({ path: path.join(salida, 'consola.png'), fullPage: true });
  await pagina.click('#consola-ver');
  await pagina.waitForSelector('.vista[data-vista="visor"]:not([hidden]) #visor-marco[data-listo="si"]');
  comprobar(true, 'el visor abre el resultado del script');

  console.log('== consola: comandos sueltos');
  await abrir();
  await pagina.click('#consola-linea');
  await pagina.keyboard.type('loa');
  await pagina.keyboard.press('Tab');
  comprobar((await pagina.inputValue('#consola-linea')) === 'load ', 'Tab completa el comando');
  await pagina.keyboard.type('resu');
  await pagina.keyboard.press('Tab');
  comprobar((await pagina.inputValue('#consola-linea')) === 'load resultado.fit ', 'Tab completa el archivo');
  await intro();
  comprobar(/siril> load resultado\.fit\nReading FITS/.test(await log()), 'load');
  const entera = /Mean: [^\n]*/.exec(await orden('stat'))?.[0];
  comprobar(Boolean(entera), `stat: ${entera?.slice(0, 60)}…`);
  comprobar(/lights\/\n/.test(await orden('ls')) && /resultado\.fit/.test(await log()), 'ls enseña la carpeta');
  comprobar(/no hace falta/.test(await orden('exit')) && /Mean:/.test(await orden('stat')), '«exit» no cierra el motor y la imagen sigue cargada');
  await orden('close');
  comprobar(/Error in line 1 \('stat'\)/.test(await orden('stat')), 'un comando que falla dice por qué');

  console.log('== ajustes, selección e imagen no pasan a las demás pantallas');
  await orden('load resultado');
  const trozo = /Mean: [^\n]*/.exec(await orden('boxselect 20 20 30 30') && await orden('stat'))?.[0];
  comprobar(trozo && trozo !== entera, 'boxselect: stat mide solo la selección');
  await escribirScript('setext fits\nset16bits\nsetcompress 1 -type=rice 16\nsetcpu 2\nsetfindstar -sigma=0.5\nload resultado\nload no-existe\nstat');
  await pagina.keyboard.press('Control+Enter');
  await pagina.waitForSelector('#consola-error:not([hidden])');
  comprobar((await pagina.textContent('#consola-error-titulo')) === 'El script paró en la línea 7: load no-existe' && /Error in line 7/.test(await log()), 'un script que falla dice la línea');
  comprobar((await pagina.$$eval('#consola-numeros span', (l) => l.map((x) => x.dataset.estado?.[0] ?? '-').join(''))) === 'hhhhhhf-', 'y la marca; lo de después no se ejecuta');
  comprobar((await ajustes()) !== deFabrica, '(control) el script sí cambió los ajustes');
  await pagina.goto(`${url}#/editar/${id}`);
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-previa[data-listo="si"]');
  comprobar((await ajustes()) === deFabrica, 'al usar Editar el motor, los ajustes y los hilos vuelven a ser los de antes');
  await abrir();
  comprobar(/Otra pantalla usó el motor/.test(await log()), 'la consola lo cuenta');
  await orden('load resultado');
  comprobar(/Mean: [^\n]*/.exec(await orden('stat'))?.[0] === entera, 'la selección tampoco queda: stat mide la imagen entera');

  console.log('== cancelar, exit y guardar');
  await pagina.fill('#consola-texto', Array.from({ length: 400 }, () => 'load resultado').join('\n'));
  await pagina.click('#consola-ejecutar');
  await pagina.waitForFunction(() => document.querySelectorAll('#consola-numeros [data-estado="hecha"]').length > 3);
  await pagina.click('#consola-cancelar');
  await quieto();
  const cancelado = await pagina.textContent('#consola-estado');
  comprobar(/^Cancelado en la línea \d+\.$/.test(cancelado) && Number(/\d+/.exec(cancelado)[0]) < 400 && await pagina.isHidden('#consola-error'), cancelado);
  await escribirScript('load resultado\nexit\nload no-existe');
  await pagina.click('#consola-ejecutar');
  await quieto();
  await pagina.waitForSelector('#consola-estado:not([hidden])');
  comprobar(/^Script terminado/.test(await pagina.textContent('#consola-estado')) && /Mean:/.test(await orden('stat')), 'en un script, «exit» lo acaba y el motor sigue');
  await pagina.fill('#consola-nombre', 'Mi prueba');
  await pagina.click('#consola-guardar');
  await pagina.waitForFunction(() => document.getElementById('consola-guardado').textContent === 'Guardado como «Mi prueba.ssf».');
  await pagina.reload();
  await pagina.waitForSelector('#estado-motor[data-estado="listo"]');
  await lista();
  comprobar((await pagina.inputValue('#consola-texto')) === 'load resultado\nexit\nload no-existe' && (await pagina.$$eval('#consola-abrir option', (l) => l.map((x) => x.value))).includes('g:Mi prueba.ssf'),
    'al recargar, el texto y el script guardado siguen ahí');
  comprobar(errores.length === 0, `sin errores en la página${errores.length ? `: ${errores.join(' | ')}` : ''}`);
} catch (e) {
  console.log(e.message.startsWith('FALLO') ? e.message : `FALLO: ${e.stack}`);
  if (errores.length) console.log(`errores en la página: ${errores.join(' | ')}`);
  await pagina.screenshot({ path: path.join(salida, 'fallo.png'), fullPage: true }).catch(() => {});
  rc = 1;
} finally {
  await ctx.close();
  fs.rmSync(perfil, { recursive: true, force: true });
}
process.exit(rc);
