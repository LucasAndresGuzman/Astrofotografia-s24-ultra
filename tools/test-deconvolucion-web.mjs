// Prueba G4 en Chromium: la deconvolución con el motor wasm sobre la imagen de referencia de A4
// (result.fit: 20 tomas sintéticas apiladas, en color). Para cada caso: la PSF (makepsf), la
// deconvolución, la FWHM media de las estrellas antes y después (findstar) y la imagen, que
// se sube a CARPETA para que tools/test-deconvolucion-web.sh la compare con siril-cli. Además:
// el progreso llega a la página mientras trabaja, y cancelar a mitad deja la imagen sin tocar.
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
  const pagina = await (await navegador.newContext()).newPage();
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
  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ fwhm0, casos: resultados }, null, 1));
  await pagina.evaluate(() => window.motor.cerrar());
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
