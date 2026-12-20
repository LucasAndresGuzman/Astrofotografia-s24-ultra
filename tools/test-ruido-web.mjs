// Prueba G5 en Chromium: la reducción de ruido con el motor wasm sobre la imagen de referencia de
// A4 (result.fit: 20 tomas sintéticas apiladas, en color). Para cada preajuste: denoise, el ruido
// del fondo antes y después (bgnoise), la FWHM de las estrellas (findstar: no se deben emborronar)
// y la imagen, que se sube a CARPETA para que tools/test-ruido-web.sh la compare con siril-cli.
// Además: el progreso llega a la página mientras trabaja, y cancelar a mitad deja la imagen sin
// tocar. NL-Bayes reparte la imagen en trozos según los hilos: setcpu 4, igual que siril-cli.
//   node tools/test-ruido-web.mjs URL CARPETA      (lo lanza tools/test-ruido-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { comandosRuido, leerRuido, leerBgnoise } from '../web/app/ruido.js';
import { leerFwhm } from '../web/app/deconvolucion.js';

const [url, carpeta] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};
const media = (v) => v.reduce((a, b) => a + b, 0) / v.length;

// los preajustes de la app, y «Más detalle» (DA3D) con el de en medio
export const CASOS = {
  suave: { nivel: 'suave' },
  media: { nivel: 'media' },
  fuerte: { nivel: 'fuerte' },
  detalle: { nivel: 'media', detalle: true },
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
    // la profundidad no depende de lo guardado; los hilos, como siril-cli
    await window.motor.ejecutar('set32bits');
    await window.motor.ejecutar('setcpu 4');
    window.correr = async (linea) => {
      const t0 = performance.now();
      const r = await window.motor.ejecutar(linea);
      return { estado: r.estado, registro: (r.registro ?? []).map((x) => x.texto ?? x), ms: Math.round(performance.now() - t0) };
    };
  });

  const antes = await pagina.evaluate(async () => {
    await window.correr('load ref');
    return { ruido: (await window.correr('bgnoise')).registro, estrellas: (await window.correr('findstar')).registro };
  });
  const ruido0 = leerBgnoise(antes.ruido);
  const fwhm0 = leerFwhm(antes.estrellas);
  ok(ruido0?.length === 3 && fwhm0, 'ruido y estrellas de la referencia',
    ruido0 && fwhm0 && `ruido del fondo ${media(ruido0).toExponential(2)}; ${fwhm0.estrellas} estrellas, FWHM ${fwhm0.fwhm.toFixed(2)} px`);

  for (const [nombre, caso] of Object.entries(CASOS)) {
    const [comando] = comandosRuido(caso);
    const r = await pagina.evaluate(async ([nombre, comando]) => {
      window.progresos.length = 0;
      await window.correr('load ref');
      const dn = await window.correr(comando);
      const bg = await window.correr('bgnoise');
      const fs = await window.correr('findstar');
      await window.correr(`save dn-${nombre}`);
      const bytes = await window.motor.leer(`dn-${nombre}.fit`);
      const subida = (await fetch(`/subida/web-${nombre}.fit`, { method: 'PUT', body: bytes })).ok;
      return { dn: dn.registro, estado: dn.estado, ms: dn.ms, bgnoise: bg.registro, findstar: fs.registro, subida,
        progresos: window.progresos.filter((p) => p.fraccion > 0 && p.fraccion < 1).length };
    }, [nombre, comando]);
    const dn = leerRuido(r.dn);
    const ruido = leerBgnoise(r.bgnoise);
    const fwhm = leerFwhm(r.findstar);
    const queda = ruido ? media(ruido) / media(ruido0) : 1;
    // cuánto debe bajar: la mezcla deja (1 − m) del ruido original, y NL-Bayes quita casi todo lo demás
    const esperado = 1 - (caso.detalle ? 0.8 : { suave: 0.5, media: 0.8, fuerte: 1 }[caso.nivel]);
    const cambioFwhm = fwhm ? fwhm.fwhm / fwhm0.fwhm - 1 : 1;
    ok(!dn.error && r.estado === 'ok' && r.subida && ruido && queda < esperado + 0.2 && Math.abs(cambioFwhm) < 0.1,
      `${nombre}: ${comando}`, dn.error ??
      `${(r.ms / 1000).toFixed(1)} s; ruido del fondo ×${queda.toFixed(2)} (${media(ruido0).toExponential(2)} → ${ruido && media(ruido).toExponential(2)}); FWHM ${fwhm0.fwhm.toFixed(2)} → ${fwhm?.fwhm.toFixed(2)} px`);
    resultados[nombre] = { comandos: [comando], ms: r.ms, ruido, queda, fwhm: fwhm?.fwhm ?? null, dn, progresos: r.progresos };
  }
  const n = resultados;
  ok(n.suave.queda > n.media.queda && n.media.queda > n.fuerte.queda && n.detalle.queda < n.media.queda,
    'los preajustes van de menos a más', `queda ×${n.suave.queda.toFixed(2)} / ×${n.media.queda.toFixed(2)} / ×${n.fuerte.queda.toFixed(2)}; con más detalle ×${n.detalle.queda.toFixed(2)}`);
  ok(Object.values(n).every((x) => x.progresos > 0), 'el progreso llega a la página mientras trabaja',
    Object.entries(n).map(([k, x]) => `${k}: ${x.progresos}`).join(', '));

  // cancelar a mitad: con DA3D (lo más lento), cuando ya va por la segunda pasada
  const c = await pagina.evaluate(async () => {
    await window.correr('load ref');
    window.progresos.length = 0;
    const t0 = performance.now();
    const marcha = window.correr('denoise -da3d');
    // en plena segunda pasada (DA3D), la larga
    while (!window.progresos.some((p) => /DA3D/.test(p.texto ?? '') && p.fraccion > 0.1 && p.fraccion < 1) && performance.now() - t0 < 60_000) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const tc = performance.now();
    await window.motor.cancelar();
    const r = await marcha;
    const fin = performance.now();
    const despues = await window.correr('save dn-cancelada');
    const bytes = await window.motor.leer('dn-cancelada.fit');
    const subida = (await fetch('/subida/web-cancelada.fit', { method: 'PUT', body: bytes })).ok;
    // y la siguiente trabaja (no queda la marca de cancelar puesta)
    await window.correr('load ref');
    const otra = await window.correr('denoise');
    const bg = await window.correr('bgnoise');
    return { estado: r.estado, registro: r.registro, antes: Math.round(tc - t0), tarda: Math.round(fin - tc), sigue: despues.estado, subida,
      otra: otra.estado, bgnoise: bg.registro, enDa3d: window.progresos.some((p) => /DA3D/.test(p.texto ?? '')) };
  });
  const cancelada = leerRuido(c.registro);
  const tras = leerBgnoise(c.bgnoise);
  ok(c.enDa3d && c.tarda < 3000 && c.sigue === 'ok' && c.subida && cancelada.error, 'cancelar a mitad: para enseguida y el motor sigue',
    `cancelado en DA3D tras ${(c.antes / 1000).toFixed(1)} s, paró en ${(c.tarda / 1000).toFixed(2)} s; Siril: «${cancelada.error ?? 'terminó'}» (estado «${c.estado}»)`);
  ok(c.otra === 'ok' && tras && Math.abs(media(tras) - media(n.fuerte.ruido)) < 1e-9, 'después de cancelar, la siguiente trabaja',
    tras && `ruido ${media(tras).toExponential(3)}, como la primera vez`);
  resultados.cancelada = { ...c, leido: cancelada };
  await pagina.evaluate(() => window.motor.cerrar());

  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ ruido0, fwhm0, casos: resultados }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
