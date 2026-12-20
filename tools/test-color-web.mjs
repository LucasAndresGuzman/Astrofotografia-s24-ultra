// Prueba G3 en Chromium: la corrección fotométrica de color (pcc) con el motor wasm y los
// catálogos locales de G1, sobre una foto sintética del cielo de verdad con un tinte conocido.
// Siril (wasm) da las estrellas del campo, tools/cielo-real.py --color pinta la foto (cada
// estrella con el color de su B−V según el modelo de Siril, y todo por las ganancias del
// tinte), se resuelve la placa (G2) y pcc tiene que devolver 1/ganancia en cada canal.
// Deja en CARPETA la foto, la corregida por el motor wasm (color-pcc-web.fit), el plan y el
// registro, para que tools/test-color-web.sh lo compare con siril-cli.
// G3b: luego hace lo mismo desde la app (Astrometría resuelve y deja el WCS en resultado.fit,
// Editar con «Color fotométrico: PCC» y «Aplicar») y deja resultado-web.fit, editado-web.fit y
// editar-web.json (factores y comandos) para repetirlo con siril-cli.
//   node tools/test-color-web.mjs URL CARPETA      (lo lanza tools/test-color-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerPcc } from '../web/app/color.js';

const [url, carpeta] = process.argv.slice(2);
const RAIZ = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CIELO = path.join(RAIZ, 'tools', 'cielo-real.py');
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};

// tele 5× en Orión (como en G2) con el tinte de un cielo de ciudad mal balanceado
export const CASO = {
  verdad: { centro: [83.0, -1.5], escala: 32.29, giro: 12, k1: 2e-9, color: [0.8, 1.0, 1.4] },
  pista: { ra: 83.82, dec: -5.39, focal35: 111 }, mag: 10, tamano: [2000, 1500],
};
// lo que tiene que dar pcc: 1/ganancia, normalizado al mayor
const esperado = (() => {
  const k = CASO.verdad.color.map((g) => 1 / g);
  const m = Math.max(...k);
  return k.map((x) => x / m);
})();

const navegador = await chromium.launch();
try {
  const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  await pagina.goto(`${url}/catalogos/indice.json`);
  ok(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (hilos del motor)');
  await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const c = await import('/app/catalogos.js');
    const { MotorSiril } = await import('/motor/siril.js');
    const al = await AlmacenOpfs.abrir();
    const marca = await c.descargarCatalogos({ almacen: al, base: '/catalogos/' });
    window.motor = await MotorSiril.crear({ almacenamiento: 'opfs' });
    await window.motor.script(c.comandosCatalogos(marca).join('\n'));
    window.correr = async (lineas) => {
      const t0 = performance.now();
      const r = await window.motor.script(lineas);
      const registro = r.comandos?.flatMap((x) => (x.registro ?? []).map((y) => y.texto ?? y)) ?? [];
      return { estado: r.estado, registro, ms: Math.round(performance.now() - t0) };
    };
    window.subir = async (nombre) => {
      const datos = new Uint8Array(await (await fetch(`/datos/${nombre}`)).arrayBuffer());
      await window.motor.escribir(nombre, datos);
      return `${window.motor.carpeta}/${nombre}`;
    };
  });

  const { verdad: v, pista } = CASO;
  const comunes = ['--centro', v.centro.join(','), '--escala', String(v.escala), '--giro', String(v.giro),
    '--tamano', CASO.tamano.join('x')];
  // 1. las estrellas del campo, con su B y su V
  execFileSync('python3', ['-I', CIELO, '--campo', path.join(carpeta, 'campo.fit'), ...comunes]);
  const csv = await pagina.evaluate(async (mag) => {
    const ruta = await window.subir('campo.fit');
    const r = await window.correr(`load ${ruta}\nconesearch ${mag} -out=${window.motor.carpeta}/estrellas.csv`);
    if (r.estado !== 'ok') return { error: r.registro.slice(-5).join(' | ') };
    return { texto: new TextDecoder().decode(await window.motor.leer('estrellas.csv')) };
  }, CASO.mag);
  if (csv.error) throw new Error(`estrellas del campo: ${csv.error}`);
  fs.writeFileSync(path.join(carpeta, 'estrellas.csv'), csv.texto);
  // 2. la foto en color, con el tinte
  const pintada = execFileSync('python3', ['-I', CIELO, path.join(carpeta, 'estrellas.csv'), path.join(carpeta, 'color.fit'),
    ...comunes, '--k1', String(v.k1), '--color', v.color.join(',')]).toString().trim();
  ok(true, 'foto sintética en color', pintada.replace(/^.*?: /, '') + `, tinte ${v.color.join(' / ')}`);

  // 3. resolver (G2) y corregir el color
  const r = await pagina.evaluate(async ([pista, tamano]) => {
    const A = await import('/app/astrometria.js');
    const ruta = await window.subir('color.fit');
    const plan = A.planResolver({ ruta, ancho: tamano[0], alto: tamano[1], focal35: pista.focal35, ra: pista.ra, dec: pista.dec,
      salida: `${window.motor.carpeta}/resuelta` });
    if (plan.pasos.length !== 1) return { error: 'el plan tenía que ser de un paso' };
    const resuelta = await window.correr(plan.pasos[0].script);
    const sol = A.leerSolucion(resuelta.registro);
    if (sol.error) return { error: sol.error };
    const pcc = await window.correr(`load ${window.motor.carpeta}/resuelta.fit\npcc\nsave ${window.motor.carpeta}/color-pcc`);
    // la imagen corregida, a la carpeta de la prueba (PUT del servidor de pruebas)
    const bytes = await window.motor.leer('color-pcc.fit');
    const subida = await fetch('/subida/color-pcc-web.fit', { method: 'PUT', body: bytes });
    return { script: plan.pasos[0].script, msResolver: resuelta.ms, ms: pcc.ms, estado: pcc.estado, registro: pcc.registro,
      subida: subida.ok };
  }, [pista, CASO.tamano]);
  if (r.error) throw new Error(`resolver: ${r.error}`);
  fs.writeFileSync(path.join(carpeta, 'pcc-web.log'), r.registro.join('\n'));
  // el mismo platesolve para siril-cli, con rutas relativas
  fs.writeFileSync(path.join(carpeta, 'platesolve.txt'), r.script.split('\n').find((l) => l.startsWith('platesolve')));
  if (!r.subida) throw new Error('no se pudo guardar color-pcc-web.fit');
  ok(true, 'resuelta', `${(r.msResolver / 1000).toFixed(1)} s`);
  const p = leerPcc(r.registro);
  ok(!p.error && r.estado === 'ok', 'pcc con los catálogos locales', p.error ?? `${p.estrellas} estrellas, ${(r.ms / 1000).toFixed(1)} s`);
  if (!p.error) {
    const peor = Math.max(...p.factores.map((k, i) => Math.abs(k / esperado[i] - 1)));
    ok(peor < 0.03, 'deshace el tinte', `factores ${p.factores.join(' / ')}; esperados ${esperado.map((x) => x.toFixed(3)).join(' / ')}; error máximo ${(peor * 100).toFixed(1)} %`);
    fs.writeFileSync(path.join(carpeta, 'pcc-web.json'), JSON.stringify({ ...p, esperado, ms: r.ms }, null, 1));
  }
  await pagina.evaluate(() => window.motor.cerrar());

  // ── G3b: lo mismo desde la app: Astrometría deja el WCS en resultado.fit y Editar corre pcc ──
  console.log('== color fotométrico desde Editar (G3b)');
  const idProyecto = await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { Proyectos } = await import('/app/proyectos.js');
    const al = await AlmacenOpfs.abrir();
    const p = await new Proyectos(al).crear('Orión en color');
    await al.escribir(`proyectos/${p.id}/resultado.fit`, new Uint8Array(await (await fetch('/datos/color.fit')).arrayBuffer()));
    return p.id;
  });
  const pcc = '#editar-pcc';
  // sin astrometría: PCC no se puede elegir y la tarjeta lleva a resolverla
  await pagina.goto(`${url}/app/index.html#/editar/${idProyecto}`);
  await pagina.waitForSelector(`${pcc}[data-estado="sin-astrometria"]`, { timeout: 60_000 });
  const antes = await pagina.evaluate(() => ({
    desactivado: document.querySelector('#editar-pcc-metodo [data-pcc="pcc"]').disabled,
    enlace: document.getElementById('editar-pcc-ir').getAttribute('href'),
  }));
  ok(antes.desactivado && antes.enlace === `#/astrometria/${idProyecto}`, 'sin astrometría: PCC desactivado, con el enlace para resolverla');
  // resolver desde la pantalla, con el objeto y la focal de la pista
  await pagina.goto(`${url}/app/index.html#/astrometria/${idProyecto}`);
  await pagina.waitForSelector('.vista[data-vista="astrometria"]:not([hidden]):not([data-mirando])', { state: 'attached', timeout: 60_000 });
  await pagina.fill('#astrometria-buscar', 'M42');
  await pagina.click('#astrometria-sugerencias button');
  await pagina.fill('#astrometria-focal', String(pista.focal35));
  await pagina.waitForSelector('#astrometria-resolver:not([disabled])', { timeout: 120_000 });
  await pagina.click('#astrometria-resolver');
  await pagina.waitForSelector('#astrometria-solucion:not([hidden]), #astrometria-error:not([hidden])', { timeout: 120_000 });
  const fallo = await pagina.evaluate(() => (document.getElementById('astrometria-error').hidden ? null : document.getElementById('astrometria-error').innerText));
  if (fallo) throw new Error(`Astrometría: ${fallo}`);
  ok(true, 'resuelta desde la pantalla Astrometría (desde M42)');
  // Editar: elegir PCC, ver los factores y aplicar
  await pagina.goto(`${url}/app/index.html#/editar/${idProyecto}`);
  await pagina.waitForSelector(`${pcc}[data-estado="no"]`, { timeout: 60_000 });
  await pagina.waitForSelector('#editar-previa[data-listo="si"]', { timeout: 120_000 });
  const t1 = Date.now();
  await pagina.click('#editar-pcc-metodo [data-pcc="pcc"]');
  await pagina.waitForSelector(`${pcc}[data-estado="aplicado"], ${pcc}[data-estado="fallo"]`, { timeout: 180_000 });
  await pagina.waitForSelector('#editar-previa[data-listo="si"]', { timeout: 120_000 });
  const tarjeta = await pagina.evaluate(() => ({
    estado: document.getElementById('editar-pcc').dataset.estado,
    texto: document.getElementById('editar-pcc-estado').textContent,
    error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText,
    comandos: document.getElementById('editar-comandos').textContent,
  }));
  ok(tarjeta.estado === 'aplicado', 'PCC al preparar la vista previa', tarjeta.error ?? `${((Date.now() - t1) / 1000).toFixed(1)} s`);
  const enPantalla = /R\s([\d,]+) · G\s([\d,]+) · B\s([\d,]+)/.exec(tarjeta.texto)?.slice(1).map((x) => Number(x.replace(',', '.')));
  ok(enPantalla && enPantalla.every((k, i) => Math.abs(k / esperado[i] - 1) < 0.03) && tarjeta.comandos.startsWith('pcc\n'),
    'factores en la tarjeta (deshacen el tinte) y «pcc» en los comandos', tarjeta.texto);
  await pagina.click('#editar-aplicar');
  await pagina.waitForSelector('#editar-resultado[data-aplicados="1"], #editar-error:not([hidden])', { timeout: 180_000 });
  const aplicado = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const al = await AlmacenOpfs.abrir();
    const ed = JSON.parse(await al.leerTexto(`proyectos/${id}/edicion.json`));
    const subir = async (de, a) => (await fetch(`/subida/${a}`, { method: 'PUT', body: await al.leer(`proyectos/${id}/${de}`) })).ok;
    return { ed, resultado: document.getElementById('editar-resultado').textContent,
      error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText,
      subidas: await subir('resultado.fit', 'resultado-web.fit') && await subir('editado.fit', 'editado-web.fit') };
  }, idProyecto);
  const cal = aplicado.ed.aplicado?.calibracion;
  ok(!aplicado.error && cal?.metodo === 'pcc' && aplicado.ed.calibracion === 'pcc' && aplicado.subidas,
    'aplicado al resultado con PCC (edicion.json y editado.fit)', aplicado.error ?? aplicado.resultado);
  if (cal?.factores && enPantalla) {
    ok(cal.factores.every((k, i) => Math.abs(k - enPantalla[i]) < 0.0015), 'los mismos factores al aplicar que en la vista previa',
      cal.factores.join(' / '));
    fs.writeFileSync(path.join(carpeta, 'editar-web.json'), JSON.stringify({ ...cal, comandos: aplicado.ed.aplicado.comandos }, null, 1));
  }
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
