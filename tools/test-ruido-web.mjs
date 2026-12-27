// Prueba G5 en Chromium: la reducción de ruido con el motor wasm sobre la imagen de referencia de
// A4 (result.fit: 20 tomas sintéticas apiladas, en color). Para cada preajuste: denoise, el ruido
// del fondo antes y después (bgnoise), la FWHM de las estrellas (findstar: no se deben emborronar)
// y la imagen, que se sube a CARPETA para que tools/test-ruido-web.sh la compare con siril-cli.
// Además: el progreso llega a la página mientras trabaja, y cancelar a mitad deja la imagen sin
// tocar. NL-Bayes reparte la imagen en trozos según los hilos: setcpu 4, igual que siril-cli.
// G5b: lo mismo desde la tarjeta Ruido de Editar (vista previa, «Aplicar» y «Cancelar»); el
// editado.fit se sube para compararlo con siril-cli, con los mismos hilos que usó la app.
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

  // ── G5b: la tarjeta Ruido de Editar, con el motor de la app ──
  console.log('== la reducción de ruido desde Editar (G5b)');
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
  const tarjeta = '#editar-paso-ruido';
  const listo = async () => {
    await pagina.waitForSelector(`${tarjeta}[data-estado="lista"], ${tarjeta}[data-estado="fallo"], ${tarjeta}[data-estado="no"]`, { timeout: 180_000 });
    await pagina.waitForSelector('#editar-previa[data-listo="si"]', { timeout: 120_000 });
  };
  const leerTarjeta = () => pagina.evaluate(() => ({
    estado: document.getElementById('editar-paso-ruido').dataset.estado,
    texto: document.getElementById('editar-ruido-estado').textContent,
    comandos: document.getElementById('editar-comandos').textContent,
    error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText,
    progreso: !document.getElementById('editar-progreso').hidden,
  }));
  // ruido Media: vista previa y «Aplicar» al resultado entero (se compara con siril-cli)
  let t1 = Date.now();
  await pagina.click('#editar-ruido-metodo [data-valor="media"]');
  const vioProgreso = await pagina.waitForSelector('#editar-progreso:not([hidden])', { timeout: 10_000 }).then(() => true, () => false);
  await listo();
  const media1 = await leerTarjeta();
  const queda1 = Number(/Queda el (\d+) %/.exec(media1.texto)?.[1]);
  ok(media1.estado === 'lista' && queda1 > 20 && queda1 < 60 && media1.comandos.startsWith('denoise -mod=0.8\n') && !media1.progreso,
    'Media en la vista previa', media1.error ?? `${media1.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  ok(vioProgreso, 'la barra de progreso se ve mientras quita el ruido');
  t1 = Date.now();
  await pagina.click('#editar-aplicar');
  await pagina.waitForSelector('#editar-resultado[data-aplicados="1"], #editar-error:not([hidden])', { timeout: 180_000 });
  const aplicado = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { motorActual } = await import('/app/motor-compartido.js');
    const al = await AlmacenOpfs.abrir();
    const ed = JSON.parse(await al.leerTexto(`proyectos/${id}/edicion.json`));
    const f = await al.archivo(`proyectos/${id}/editado.fit`);
    const subida = (await fetch('/subida/web-editar.fit', { method: 'PUT', body: await f.arrayBuffer() })).ok;
    return { ed, fecha: f.lastModified, subida, texto: document.getElementById('editar-resultado').textContent,
      hilos: (await motorActual().memoria()).hilos,
      error: document.getElementById('editar-error').hidden ? null : document.getElementById('editar-error').innerText };
  }, idProyecto);
  ok(!aplicado.error && aplicado.subida && aplicado.ed.aplicado?.comandos?.[0] === 'denoise -mod=0.8',
    'aplicado al resultado con el ruido', aplicado.error ?? `${aplicado.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s, ${aplicado.hilos} hilos)`);
  resultados.editar = { comandos: aplicado.ed.aplicado?.comandos ?? [], hilos: aplicado.hilos };

  // con nitidez Wiener: el ruido va después. Wiener casi cuadruplica el ruido del fondo y le
  // da estructura, y NL-Bayes quita menos (siril-cli igual: con Media queda el 49 % en la copia de
  // 1024 px, frente al 43 % sin nitidez; con el Siril de antes de I4, el 72 %)
  t1 = Date.now();
  await pagina.click('#editar-nitidez-metodo [data-valor="wiener"]');
  await listo();
  const media2 = await leerTarjeta();
  const queda2 = Number(/Queda el (\d+) %/.exec(media2.texto)?.[1]);
  ok(media2.estado === 'lista' && queda2 > queda1 && queda2 < 90 && media2.comandos.startsWith('makepsf stars -sym\nwiener -alpha=500\ndenoise -mod=0.8\n'),
    'con nitidez Wiener: el ruido va después y quita menos', media2.error ?? `${media2.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);

  // «Más detalle» (DA3D, lento): se ve el progreso y se cancela la vista previa → sin ruido.
  // Al cancelar no se vuelve a pedir lo mismo (H5: el motor se soltaba antes de quitarlo)
  await pagina.evaluate(async () => {
    const { motorActual } = await import('/app/motor-compartido.js');
    const m = motorActual(), ejecutar = m.ejecutar.bind(m);
    window.mandados = [];
    m.ejecutar = (l) => { window.mandados.push(l); return ejecutar(l); };
  });
  await pagina.check('#editar-ruido-detalle');
  await pagina.waitForFunction(() => !document.getElementById('editar-progreso').hidden &&
    /ruido/.test(document.getElementById('editar-progreso-texto').textContent), null, { timeout: 120_000 });
  // NL-Bayes tarda un segundo en la copia; DA3D, bastante más: se cancela en DA3D
  await pagina.waitForTimeout(3000);
  const conProgreso = await pagina.textContent('#editar-progreso-texto');
  await pagina.click('#editar-cancelar');
  await listo();
  const quitada = await pagina.evaluate(() => ({
    estado: document.getElementById('editar-paso-ruido').dataset.estado,
    aviso: document.getElementById('editar-resultado').textContent,
    elegido: document.querySelector('#editar-ruido-metodo [aria-pressed="true"]')?.dataset.valor,
    nitidez: document.querySelector('#editar-nitidez-metodo [aria-pressed="true"]')?.dataset.valor,
  }));
  ok(quitada.estado === 'no' && quitada.elegido === 'no' && quitada.nitidez === 'wiener' && quitada.aviso === 'Reducción de ruido cancelada.',
    'cancelar la vista previa: el ruido se quita y la nitidez sigue', `${conProgreso} → ${quitada.aviso}`);
  const da3d = await pagina.evaluate(() => window.mandados.filter((l) => l.includes('-da3d')).length);
  ok(da3d === 1, 'lo cancelado no se vuelve a calcular', `${da3d} vez`);

  // cancelar «Aplicar» a mitad: Media con más detalle (DA3D en el resultado entero)
  t1 = Date.now();
  await pagina.click('#editar-ruido-metodo [data-valor="media"]');
  await listo();
  const media3 = await leerTarjeta();
  ok(media3.estado === 'lista' && media3.comandos.includes('denoise -mod=0.8 -da3d'), 'Media con más detalle en la vista previa',
    media3.error ?? `${media3.texto} (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  await pagina.click('#editar-aplicar');
  // Wiener y NL-Bayes tardan unos 2,5 s en el resultado entero; DA3D, bastante más: se cancela en DA3D
  await pagina.waitForFunction(() => !document.getElementById('editar-progreso').hidden &&
    document.getElementById('editar-progreso-texto').textContent.startsWith('Aplicando'), null, { timeout: 60_000 });
  await pagina.waitForTimeout(5000);
  ok(!(await pagina.isHidden('#editar-progreso')), 'aplicando con más detalle: sigue trabajando a los 5 s', await pagina.textContent('#editar-progreso-texto'));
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
  ok(trasCancelar.fecha === aplicado.fecha && trasCancelar.aplicados === '1' && trasCancelar.comandos.includes('denoise -mod=0.8') && !trasCancelar.progreso && trasCancelar.aplicar,
    'cancelar «Aplicar»: para y editado.fit no cambia', `en ${((Date.now() - t1) / 1000).toFixed(1)} s`);

  fs.writeFileSync(path.join(carpeta, 'resultados-web.json'), JSON.stringify({ ruido0, fwhm0, casos: resultados }, null, 1));
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
