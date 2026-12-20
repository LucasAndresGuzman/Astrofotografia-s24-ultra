// Prueba G4 en Chromium: la deconvolución con el motor wasm sobre la imagen de referencia de A4
// (result.fit: 20 tomas sintéticas apiladas, en color). Para cada caso: la PSF (makepsf), la
// deconvolución, la FWHM media de las estrellas antes y después (findstar) y la imagen, que
// se sube a CARPETA para que tools/test-deconvolucion-web.sh la compare con siril-cli. Además:
// el progreso llega a la página mientras trabaja, y cancelar a mitad deja la imagen sin tocar.
// G4b: lo mismo desde la tarjeta Nitidez de Editar (vista previa, «Aplicar» y «Cancelar»); el
// editado.fit se sube para compararlo con siril-cli.
//   node tools/test-deconvolucion-web.mjs URL CARPETA      (lo lanza tools/test-deconvolucion-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { comandosPsf, comandosDeconvolucion, leerPsf, leerAplicada, leerFwhm } from '../web/app/deconvolucion.js';

const [url, carpeta] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};

// los casos: la PSF de las estrellas con los tres métodos, y una gaussiana a mano
export const CASOS = {
  rl: { psf: 'estrellas', metodo: 'rl', iteraciones: 10 },
  'rl-tv': { psf: 'estrellas', metodo: 'rl', iteraciones: 30, regularizar: true, alpha: 3000 },
  sb: { psf: 'estrellas', metodo: 'sb' },
  wiener: { psf: 'estrellas', metodo: 'wiener' },
  gauss: { psf: 'gauss', fwhm: 3.5, metodo: 'rl', iteraciones: 10 },
};

const navegador = await chromium.launch();
const resultados = {};
try {
  const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  await pagina.goto(`${url}/datos/`);
  ok(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (hilos del motor)');
  await pagina.evaluate(async () => {
    const { MotorSiril } = await import('/motor/siril.js');
    window.motor = await MotorSiril.crear();
    window.progresos = [];
    window.motor.alProgreso = (e) => window.progresos.push(e);
    await window.motor.escribir('ref.fit', new Uint8Array(await (await fetch('/datos/ref.fit')).arrayBuffer()));
    // la profundidad de la imagen no depende de lo que haya guardado Siril antes
    await window.motor.ejecutar('set32bits');
    window.correr = async (linea) => {
      const t0 = performance.now();
      const r = await window.motor.ejecutar(linea);
      return { estado: r.estado, registro: (r.registro ?? []).map((x) => x.texto ?? x), ms: Math.round(performance.now() - t0) };
    };
  });

  const antes = await pagina.evaluate(async () => {
    await window.correr('load ref');
    return (await window.correr('findstar')).registro;
  });
  const fwhm0 = leerFwhm(antes);
  ok(fwhm0 && fwhm0.estrellas > 50, 'estrellas de la referencia', fwhm0 && `${fwhm0.estrellas} estrellas, FWHM ${fwhm0.fwhm.toFixed(2)} px`);

  for (const [nombre, caso] of Object.entries(CASOS)) {
    const comandos = [...comandosPsf(caso), ...comandosDeconvolucion(caso)];
    const r = await pagina.evaluate(async ([nombre, comandos]) => {
      window.progresos.length = 0;
      await window.correr('load ref');
      const psf = await window.correr(comandos[0]);
      const dec = await window.correr(comandos[1]);
      const fs = await window.correr('findstar');
      await window.correr(`save dec-${nombre}`);
      const bytes = await window.motor.leer(`dec-${nombre}.fit`);
      const subida = (await fetch(`/subida/web-${nombre}.fit`, { method: 'PUT', body: bytes })).ok;
      return { psf: psf.registro, dec: dec.registro, estado: dec.estado, ms: dec.ms, findstar: fs.registro, subida,
        progresos: window.progresos.filter((p) => p.fraccion > 0 && p.fraccion < 1).length };
    }, [nombre, comandos]);
    const psf = leerPsf(r.psf);
    const dec = leerAplicada(r.dec);
    const fwhm = leerFwhm(r.findstar);
    const mejora = fwhm ? 1 - fwhm.fwhm / fwhm0.fwhm : 0;
    ok(!psf.error && !dec.error && r.estado === 'ok' && r.subida && fwhm && mejora > 0.2,
      `${nombre}: ${comandos.join(' → ')}`, psf.error ?? dec.error ??
      `PSF de ${psf.estrellas ?? 'gaussiana'}${psf.estrellas ? ' estrellas' : ''}; ${(r.ms / 1000).toFixed(1)} s; FWHM ${fwhm0.fwhm.toFixed(2)} → ${fwhm?.fwhm.toFixed(2)} px (−${(mejora * 100).toFixed(0)} %)`);
    resultados[nombre] = { comandos, ms: r.ms, fwhm: fwhm?.fwhm ?? null, estrellas: fwhm?.estrellas ?? null, psf, dec, progresos: r.progresos };
  }
  const conProgreso = Object.entries(resultados).filter(([, x]) => x.progresos > 0).map(([n]) => n);
  ok(conProgreso.includes('rl') && conProgreso.includes('rl-tv'), 'el progreso llega a la página mientras trabaja',
    Object.entries(resultados).map(([n, x]) => `${n}: ${x.progresos}`).join(', '));

  // cancelar a mitad: 200 iteraciones (más de 10 s); se cancela al primer progreso
  const c = await pagina.evaluate(async () => {
    await window.correr('load ref');
    await window.correr('makepsf stars -sym');
    window.progresos.length = 0;
    const t0 = performance.now();
    const marcha = window.correr('rl -mul -iters=200');
    while (!window.progresos.some((p) => p.fraccion > 0.02) && performance.now() - t0 < 30_000) await new Promise((r) => setTimeout(r, 50));
    const tc = performance.now();
    await window.motor.cancelar();
    const r = await marcha;
    const fin = performance.now();
    // ¿sigue el motor? y la imagen, ¿sin tocar?
    const despues = await window.correr('save dec-cancelada');
    const bytes = await window.motor.leer('dec-cancelada.fit');
    const subida = (await fetch('/subida/web-cancelada.fit', { method: 'PUT', body: bytes })).ok;
    // y la siguiente deconvolución trabaja (no queda la marca de cancelar puesta)
    await window.correr('load ref');
    await window.correr('makepsf stars -sym');
    const otra = await window.correr('rl -mul -iters=10');
    const fs = await window.correr('findstar');
    return { estado: r.estado, registro: r.registro.slice(-3), antes: Math.round(tc - t0), tarda: Math.round(fin - tc), sigue: despues.estado, subida,
      otra: otra.estado, findstar: fs.registro };
  });
  const tras = leerFwhm(c.findstar);
  ok(c.tarda < 3000 && c.sigue === 'ok' && c.subida, 'cancelar a mitad: para enseguida y el motor sigue',
    `200 iteraciones, cancelado tras ${(c.antes / 1000).toFixed(1)} s, paró en ${(c.tarda / 1000).toFixed(2)} s; Siril dice igual «${c.registro.at(-2)}» (estado «${c.estado}»)`);
  ok(c.otra === 'ok' && tras && Math.abs(tras.fwhm - resultados.rl.fwhm) < 1e-3, 'después de cancelar, la siguiente deconvolución trabaja',
    tras && `FWHM ${tras.fwhm.toFixed(3)} px, como la primera vez`);
  resultados.cancelada = c;
  await pagina.evaluate(() => window.motor.cerrar());

  // ── G4b: la tarjeta Nitidez de Editar, con el motor de la app ──
  console.log('== la nitidez desde Editar (G4b)');
  const idProyecto = await pagina.evaluate(async () => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { Proyectos } = await import('/app/proyectos.js');
    const al = await AlmacenOpfs.abrir();
    const p = await new Proyectos(al).crear('Referencia A4');
    await al.escribir(`proyectos/${p.id}/resultado.fit`, new Uint8Array(await (await fetch('/datos/ref.fit')).arrayBuffer()));
    return p.id;
  });
  await pagina.goto(`${url}/app/index.html#/editar/${idProyecto}`);
  await pagina.waitForSelector('#editar-previa[data-listo="si"]', { timeout: 120_000 });
  const nit = '#editar-paso-nitidez';
  const listo = async () => {
    await pagina.waitForSelector(`${nit}[data-estado="lista"], ${nit}[data-estado="fallo"], ${nit}[data-estado="no"]`, { timeout: 180_000 });
    await pagina.waitForSelector('#editar-previa[data-listo="si"]', { timeout: 120_000 });
  };
  // Richardson-Lucy con la PSF de las estrellas: se ve el progreso y la copia se afina
  let t1 = Date.now();
  await pagina.click('#editar-nitidez-metodo [data-valor="rl"]');
  const vioProgreso = await pagina.waitForSelector('#editar-progreso:not([hidden])', { timeout: 10_000 }).then(() => true, () => false);
  await listo();
  const tarjeta = await pagina.evaluate(() => ({
    estado: document.getElementById('editar-paso-nitidez').dataset.estado,
    texto: document.getElementById('editar-nitidez-estado').textContent,
    comandos: document.getElementById('editar-comandos').textContent,
    error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText,
    progreso: !document.getElementById('editar-progreso').hidden,
  }));
  ok(tarjeta.estado === 'lista' && /en \d+ de ellas/.test(tarjeta.texto) && tarjeta.comandos.startsWith('makepsf stars -sym\nrl -mul -iters=10\n') && !tarjeta.progreso,
    'Richardson-Lucy en la vista previa', tarjeta.error ?? `${tarjeta.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  ok(vioProgreso, 'la barra de progreso se ve mientras afina');
  // aplicar al resultado entero
  t1 = Date.now();
  await pagina.click('#editar-aplicar');
  await pagina.waitForSelector('#editar-resultado[data-aplicados="1"], #editar-error:not([hidden])', { timeout: 180_000 });
  const aplicado = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const al = await AlmacenOpfs.abrir();
    const ed = JSON.parse(await al.leerTexto(`proyectos/${id}/edicion.json`));
    const f = await al.archivo(`proyectos/${id}/editado.fit`);
    const subida = (await fetch('/subida/web-editar.fit', { method: 'PUT', body: await f.arrayBuffer() })).ok;
    return { ed, fecha: f.lastModified, subida, texto: document.getElementById('editar-resultado').textContent,
      error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText };
  }, idProyecto);
  ok(!aplicado.error && aplicado.subida && aplicado.ed.aplicado?.comandos?.slice(0, 2).join(' → ') === 'makepsf stars -sym → rl -mul -iters=10',
    'aplicado al resultado con la nitidez', aplicado.error ?? `${aplicado.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  resultados.editar = { comandos: aplicado.ed.aplicado?.comandos ?? [] };

  // cancelar «Aplicar» a mitad: 50 iteraciones
  await pagina.fill('#editar-nitidez-iteraciones', '1000');
  await listo();
  ok((await pagina.textContent('#editar-comandos')).includes('rl -mul -iters=50'), '50 iteraciones (la vista previa se rehace al soltar)');
  await pagina.click('#editar-aplicar');
  await pagina.waitForFunction(() => !document.getElementById('editar-progreso').hidden &&
    parseFloat(document.getElementById('editar-barra').style.width) > 5, null, { timeout: 120_000 });
  t1 = Date.now();
  await pagina.click('#editar-cancelar');
  await pagina.waitForFunction(() => document.getElementById('editar-resultado').textContent.startsWith('Cancelado'), null, { timeout: 30_000 });
  const trasCancelar = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const al = await AlmacenOpfs.abrir();
    const ed = JSON.parse(await al.leerTexto(`proyectos/${id}/edicion.json`));
    return { fecha: (await al.archivo(`proyectos/${id}/editado.fit`)).lastModified, comandos: ed.aplicado.comandos,
      aplicados: document.getElementById('editar-resultado').dataset.aplicados, progreso: !document.getElementById('editar-progreso').hidden,
      aplicar: !document.getElementById('editar-aplicar').disabled };
  }, idProyecto);
  ok(trasCancelar.fecha === aplicado.fecha && trasCancelar.aplicados === '1' && trasCancelar.comandos.includes('rl -mul -iters=10') && !trasCancelar.progreso && trasCancelar.aplicar,
    'cancelar «Aplicar»: para y editado.fit no cambia', `en ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  // cancelar la vista previa: la nitidez se quita
  await pagina.fill('#editar-nitidez-iteraciones', '980');
  await pagina.waitForFunction(() => !document.getElementById('editar-progreso').hidden &&
    parseFloat(document.getElementById('editar-barra').style.width) > 5, null, { timeout: 120_000 });
  await pagina.click('#editar-cancelar');
  await listo();
  const quitada = await pagina.evaluate(() => ({
    estado: document.getElementById('editar-paso-nitidez').dataset.estado,
    aviso: document.getElementById('editar-resultado').textContent,
    elegido: document.querySelector('#editar-nitidez-metodo [aria-pressed="true"]')?.dataset.valor,
  }));
  ok(quitada.estado === 'no' && quitada.elegido === 'no' && quitada.aviso === 'Nitidez cancelada.', 'cancelar la vista previa: la nitidez se quita', quitada.aviso);

  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ fwhm0, casos: resultados }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
