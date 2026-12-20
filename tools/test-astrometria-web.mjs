// Prueba G2 en Chromium: resolver la placa del conjunto de referencia con el motor wasm.
// Para cada caso: Siril da las estrellas del campo (conesearch con los catálogos de G1),
// tools/cielo-real.py pinta la foto, y web/app/astrometria.js arma los pasos de platesolve a
// partir de un objeto conocido alejado del centro. Se compara con la verdad: centro, escala,
// giro y la posición de las estrellas brillantes según el WCS guardado.
//   node tools/test-astrometria-web.mjs URL CARPETA      (lo lanza tools/test-astrometria-web.sh)
// SPDX-License-Identifier: GPL-3.0-or-later
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as A from '../web/app/astrometria.js';

const [url, carpeta] = process.argv.slice(2);
const CIELO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cielo-real.py');
const { chromium } = createRequire(import.meta.url)('playwright');
let fallos = 0;
const ok = (c, que, detalle = '') => {
  console.log(`  ${c ? 'OK  ' : 'FALLO'} ${que}${detalle ? ` (${detalle})` : ''}`);
  if (!c) fallos++;
};

// El conjunto de referencia. «verdad» es la foto; «pista», lo que diría quien la sacó (un
// objeto cerca del centro) y la cámara (su focal equivalente de fábrica, no la exacta).
const CASOS = [
  { nombre: 'tele 5×, Orión', mag: 10,
    verdad: { centro: [83.0, -1.5], escala: 32.29, giro: 12, k1: 2e-9 },
    pista: { objeto: 'M42', ra: 83.82, dec: -5.39, focal35: 111 } },
  { nombre: 'tele 3×, entre las Pléyades y las Híades', mag: 9,
    verdad: { centro: [60.0, 20.0], escala: 55.0, giro: 175, k1: 3e-9 },
    pista: { objeto: 'M45', ra: 56.75, dec: 24.12, focal35: 67 } },
  { nombre: 'principal 1×, Orión y Tauro', mag: 8,
    verdad: { centro: [84.0, 2.0], escala: 161.4, giro: -8, k1: 3e-9 },
    pista: { objeto: 'Betelgeuse', ra: 88.79, dec: 7.41, focal35: 23 } },
];
const [ANCHO, ALTO] = [2000, 1500];

/** Distancia angular en grados. */
function separacion(r1, d1, r2, d2) {
  const R = Math.PI / 180;
  const c = Math.sin(d1 * R) * Math.sin(d2 * R) + Math.cos(d1 * R) * Math.cos(d2 * R) * Math.cos((r1 - r2) * R);
  return Math.acos(Math.min(1, c)) / R;
}

/** Dónde pintó cielo-real.py una estrella (píxel FITS, desde 1): el mismo modelo. */
function pixelVerdad(v, ra, dec) {
  const R = Math.PI / 180;
  const [ra0, dec0] = v.centro;
  const a = (ra - ra0) * R, d = dec * R, d0 = dec0 * R;
  const den = Math.sin(d) * Math.sin(d0) + Math.cos(d) * Math.cos(d0) * Math.cos(a);
  const xi = (Math.cos(d) * Math.sin(a)) / den / R;
  const eta = (Math.sin(d) * Math.cos(d0) - Math.cos(d) * Math.sin(d0) * Math.cos(a)) / den / R;
  const c = Math.cos(v.giro * R), s = Math.sin(v.giro * R);
  let u = ((-xi * c + eta * s) * 3600) / v.escala, w = ((xi * s + eta * c) * 3600) / v.escala;
  const r2 = u * u + w * w;
  [u, w] = [u * (1 + v.k1 * r2), w * (1 + v.k1 * r2)];
  return [(ANCHO - 1) / 2 + u + 1, (ALTO - 1) / 2 + w + 1];
}

const navegador = await chromium.launch();
const informe = [];
try {
  const pagina = await (await navegador.newContext({ locale: 'es-ES' })).newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  await pagina.goto(`${url}/catalogos/indice.json`);
  ok(await pagina.evaluate(() => crossOriginIsolated), 'página aislada (hilos del motor)');

  // catálogos al OPFS y un motor para toda la prueba
  const marca = await pagina.evaluate(async () => {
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
    return marca;
  });
  ok(marca.archivos.length === 3, 'catálogos en OPFS y motor listo');

  for (const [k, caso] of CASOS.entries()) {
    const { verdad: v, pista } = caso;
    console.log(`== ${caso.nombre}`);
    const centro = v.centro.join(',');
    const comunes = ['--centro', centro, '--escala', String(v.escala), '--giro', String(v.giro),
      '--tamano', `${ANCHO}x${ALTO}`];
    // 1. las estrellas del campo, con Siril y los catálogos
    const campo = `campo${k}.fit`;
    execFileSync('python3', ['-I', CIELO, '--campo', path.join(carpeta, campo), ...comunes]);
    const csv = await pagina.evaluate(async ([campo, mag]) => {
      const ruta = await window.subir(campo);
      const r = await window.correr(`load ${ruta}\nconesearch ${mag} -out=${window.motor.carpeta}/estrellas.csv`);
      if (r.estado !== 'ok') return { error: r.registro.slice(-5).join(' | ') };
      return { texto: new TextDecoder().decode(await window.motor.leer('estrellas.csv')) };
    }, [campo, caso.mag]);
    if (csv.error) { ok(false, 'estrellas del campo', csv.error); continue; }
    const estrellas = path.join(carpeta, `estrellas${k}.csv`);
    fs.writeFileSync(estrellas, csv.texto);

    // 2. la foto
    const foto = `foto${k}.fit`;
    const pintada = execFileSync('python3', ['-I', CIELO, estrellas, path.join(carpeta, foto), ...comunes,
      '--k1', String(v.k1)]).toString().trim();
    ok(true, 'foto sintética', pintada.replace(/^.*?: /, ''));

    // 3. resolver con el plan de astrometria.js
    const desvio = separacion(pista.ra, pista.dec, ...v.centro);
    const r = await pagina.evaluate(async ([foto, pista, ancho, alto]) => {
      const A = await import('/app/astrometria.js');
      const ruta = await window.subir(foto);
      const plan = A.planResolver({ ruta, ancho, alto, focal35: pista.focal35, ra: pista.ra, dec: pista.dec,
        salida: `${window.motor.carpeta}/resuelta` });
      const pasos = [];
      let paso = plan.pasos[0];
      for (let i = 0; i < plan.pasos.length; i++) {
        const r = await window.correr(paso.script);
        const sol = A.leerSolucion(r.registro);
        pasos.push({ script: paso.script, ms: r.ms, sol, estado: r.estado,
          registro: sol.error ? r.registro.slice(-12) : undefined });
        if (sol.error) return { pasos };
        if (i + 1 < plan.pasos.length) paso = A.pasoFinal(plan, sol);
      }
      const bytes = await window.motor.leer('resuelta.fit');
      const cab = new TextDecoder('latin1').decode(bytes.slice(0, 2880 * 12));
      return { pasos, cabecera: cab };
    }, [foto, pista, ANCHO, ALTO]);
    const ms = r.pasos.reduce((s, p) => s + p.ms, 0);
    const ultimo = r.pasos.at(-1);
    ok(!ultimo.sol.error, `resuelta desde ${pista.objeto}, a ${desvio.toFixed(1)}° del centro`,
      `${r.pasos.length} paso(s), ${(ms / 1000).toFixed(1)} s`);
    if (ultimo.sol.error) {
      console.log(r.pasos.map((p) => `${p.script}\n→ ${p.sol.error ?? 'ok'}\n${(p.registro ?? []).join('\n')}`).join('\n'));
      continue;
    }
    const s = ultimo.sol;
    const w = A.leerWcs(r.cabecera);
    ok(w !== null, 'WCS guardado en el FITS', w ? `SIP ${w.a ? 'sí' : 'no'}` : '');
    if (!w) continue;
    const [ra, dec] = A.centroWcs(w, ANCHO, ALTO);
    const errCentro = separacion(ra, dec, ...v.centro) * 3600;
    ok(errCentro < 0.5 * v.escala + 5, 'centro', `${A.textoCoordenadas(ra, dec)}, a ${errCentro.toFixed(1)}″ de la verdad`);
    const errEscala = Math.abs(s.segundos / v.escala - 1) * 100;
    ok(errEscala < 0.5, 'escala', `${s.segundos.toFixed(3)}″/px, ${errEscala.toFixed(2)} %`);
    const giro = A.giroWcs(w);
    const errGiro = Math.abs(((giro - v.giro + 540) % 360) - 180);
    ok(errGiro < 0.2 && Math.abs(((s.giro - v.giro + 540) % 360) - 180) < 0.2, 'giro',
      `${giro.toFixed(2)}° (Siril: ${s.giro.toFixed(2)}°)`);
    // las estrellas brillantes: dónde están en la foto y dónde las pone el WCS
    const filas = csv.texto.trim().split('\n').slice(1).map((l) => l.split(',').map(Number));
    let peor = 0, n = 0;
    for (const [sra, sdec, , , mag] of filas) {
      if (mag > 6) continue;
      const [xv, yv] = pixelVerdad(v, sra, sdec);
      if (!(xv > 1 && xv < ANCHO && yv > 1 && yv < ALTO)) continue;
      const p = A.cieloAPixel(w, sra, sdec);
      if (!p) { peor = Infinity; continue; }
      peor = Math.max(peor, Math.hypot(p[0] - xv, p[1] - yv));
      n++;
    }
    ok(n >= 10 && peor < 2, 'estrellas brillantes en su sitio según el WCS', `${n} de magnitud ≤ 6, error máximo ${peor.toFixed(2)} px`);
    informe.push({ caso: caso.nombre, pista: pista.objeto, desvio: +desvio.toFixed(2), pasos: r.pasos.map((p) => ({ script: p.script, ms: p.ms })),
      centro: [ra, dec], errCentro: +errCentro.toFixed(1), segundos: s.segundos, giro, errEstrellasPx: +peor.toFixed(2) });
  }
  await pagina.evaluate(() => window.motor.cerrar());

  // ── G2b: la pantalla Astrometría, con la foto de la cámara principal como resultado ──
  console.log('== la pantalla Astrometría (G2b)');
  const k = CASOS.findIndex((c) => c.pista.focal35 === 23);
  // una toma de luz con el EXIF de un S24 Ultra (focal equivalente 23 mm)
  // (el EXIF se escribe a mano: según la versión de Pillow, el IFD EXIF no se guarda)
  execFileSync('python3', ['-I', '-c', `
import io, struct, sys
from PIL import Image
b = io.BytesIO(); Image.new('RGB', (64, 48), (12, 12, 12)).save(b, 'JPEG'); jpg = b.getvalue()
marca, modelo = b'samsung\\0', b'SM-S928B\\0'
ent = lambda tag, tipo, n, v: struct.pack('<HHII', tag, tipo, n, v)
# TIFF: cabecera (8), IFD0 con 3 entradas (2 + 36 + 4 = 42) en 8, IFD EXIF (1 entrada: 18) en 50, textos en 68
ifd0 = struct.pack('<H', 3) + ent(0x10f, 2, len(marca), 68) + ent(0x110, 2, len(modelo), 68 + len(marca)) + ent(0x8769, 4, 1, 50) + struct.pack('<I', 0)
exif = struct.pack('<H', 1) + struct.pack('<HHIHH', 0xa405, 3, 1, 23, 0) + struct.pack('<I', 0)
tiff = b'II*\\0' + struct.pack('<I', 8) + ifd0 + exif + marca + modelo
app1 = b'Exif\\0\\0' + tiff
open(sys.argv[1], 'wb').write(jpg[:2] + b'\\xff\\xe1' + struct.pack('>H', len(app1) + 2) + app1 + jpg[2:])`, path.join(carpeta, 'luz-exif.jpg')]);
  const idProyecto = await pagina.evaluate(async (foto) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { Proyectos } = await import('/app/proyectos.js');
    const al = await AlmacenOpfs.abrir();
    const repo = new Proyectos(al);
    const p = await repo.crear('Orión con la principal');
    const bajar = async (n) => new Uint8Array(await (await fetch(`/datos/${n}`)).arrayBuffer());
    await al.escribir(`proyectos/${p.id}/lights/luz-exif.jpg`, await bajar('luz-exif.jpg'));
    await al.escribir(`proyectos/${p.id}/resultado.fit`, await bajar(foto));
    return p.id;
  }, `foto${k}.fit`);
  await pagina.goto(`${url}/app/index.html#/astrometria/${idProyecto}`);
  const v = '.vista[data-vista="astrometria"]';
  await pagina.waitForSelector(`${v}:not([hidden]):not([data-mirando])`, { state: 'attached', timeout: 60_000 });
  const camara = await pagina.evaluate(() => ({
    exif: document.getElementById('astrometria-exif').textContent,
    elegida: document.querySelector('#astrometria-camaras [aria-pressed="true"]')?.textContent,
    focal: document.getElementById('astrometria-focal').value,
    catalogos: document.getElementById('astrometria-catalogos').hidden,
  }));
  ok(/SM-S928B.*23 mm/.test(camara.exif) && camara.elegida === '1×' && camara.focal === '23',
    'cámara leída del EXIF de la primera luz', `${camara.exif} → ${camara.elegida}`);
  ok(camara.catalogos, 'los catálogos están (no hay aviso)');
  await pagina.fill('#astrometria-buscar', 'betel');
  await pagina.click('#astrometria-sugerencias button');
  ok((await pagina.textContent('#astrometria-elegido')).includes('Betelgeuse'), 'objeto elegido: Betelgeuse');
  await pagina.waitForSelector('#astrometria-resolver:not([disabled])', { timeout: 120_000 });   // el motor arranca
  const t0 = Date.now();
  await pagina.click('#astrometria-resolver');
  await pagina.waitForSelector('#astrometria-solucion:not([hidden]), #astrometria-error:not([hidden])', { timeout: 120_000 });
  const pantalla = await pagina.evaluate(() => ({
    error: document.getElementById('astrometria-error').hidden ? null : document.getElementById('astrometria-error').innerText,
    solucion: [...document.querySelectorAll('#astrometria-solucion dt')].map((dt) => `${dt.textContent}: ${dt.nextElementSibling.textContent}`),
    estado: document.getElementById('astrometria-estado').textContent,
    boton: document.getElementById('astrometria-resolver').textContent,
  }));
  ok(!pantalla.error, 'resuelta desde la pantalla', pantalla.error ?? `${pantalla.estado} (${((Date.now() - t0) / 1000).toFixed(1)} s con la espera)`);
  const texto = pantalla.solucion.join(' | ');
  ok(texto.includes('Centro: 05h 36m 00s · +2° 00′ 00″') && texto.includes('Escala: 161,40″ por píxel')
    && texto.includes('Giro del norte: −8,0°') && /Betelgeuse, a 7,2° del centro/.test(texto), 'solución en pantalla', texto);
  ok(pantalla.boton === 'Resolver otra vez', 'botón «Resolver otra vez»');
  const json = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const al = await AlmacenOpfs.abrir();
    const j = JSON.parse(await al.leerTexto(`proyectos/${id}/astrometria.json`));
    const r = await al.archivo(`proyectos/${id}/resultado.fit`);
    const cab = new TextDecoder('latin1').decode(await r.slice(0, 2880 * 12).arrayBuffer());
    return { j, temporal: await al.existe(`proyectos/${id}/astrometria-resuelta.fit`),
      fecha: r.lastModified, wcsEnResultado: /CTYPE1 *= *'RA---TAN/.test(cab) };
  }, idProyecto);
  const w = json.j.wcs;
  const [ra, dec] = A.centroWcs(w, ANCHO, ALTO);
  ok(json.j.objeto === 'e:Betelgeuse' && json.j.focal35 === 23 && w.a && separacion(ra, dec, 84, 2) * 3600 < 5 && !json.temporal,
    'astrometria.json con el WCS (y sin el FITS temporal)', `centro del WCS a ${(separacion(ra, dec, 84, 2) * 3600).toFixed(1)}″`);
  ok(json.wcsEnResultado && json.j.resultadoModificado === json.fecha,
    'resultado.fit es ahora el FITS resuelto (con el WCS, G3b) y astrometria.json lo da por vigente');
  // al volver a la pantalla, la solución sigue ahí
  await pagina.reload();
  await pagina.waitForSelector(`${v}:not([hidden]):not([data-mirando])`, { state: 'attached', timeout: 60_000 });
  ok(await pagina.isVisible('#astrometria-solucion') && (await pagina.textContent('#astrometria-elegido')).includes('Betelgeuse'),
    'al volver: la solución y el objeto guardados');
  await pagina.screenshot({ path: path.join(carpeta, 'pantalla.png'), fullPage: true });

  // ── G2c: las anotaciones en el visor, sobre la vista previa que hace Siril ──
  console.log('== las anotaciones en el visor (G2c)');
  // vista.jpg como al procesar (app.js): estirada y reducida, aquí a la mitad para probar la escala
  const hecha = await pagina.evaluate(async (id) => {
    const { motorListo } = await import('/app/motor-compartido.js');
    const m = await motorListo();
    const c = `/opfs/proyectos/${id}`;
    const r = await m.script(`close\nload ${c}/resultado.fit\nautostretch\nresample -maxdim=1000\nsavejpg ${c}/vista 90\nclose`);
    return r.estado;
  }, idProyecto);
  ok(hecha === 'ok', 'vista.jpg hecha por Siril (1000 × 750)', hecha);
  await pagina.goto(`${url}/app/index.html#/visor/${idProyecto}`);
  await pagina.waitForSelector('#visor-marco[data-listo="si"][data-etiquetas]:not([data-etiquetas="0"])', { timeout: 60_000 });
  const visor = await pagina.evaluate(() => ({
    capas: !document.getElementById('visor-capas').hidden,
    aviso: !document.getElementById('visor-capas-aviso').hidden,
    anotaciones: document.getElementById('visor-marco').dataset.anotaciones,
    etiquetas: Number(document.getElementById('visor-marco').dataset.etiquetas),
  }));
  ok(visor.capas && !visor.aviso && visor.etiquetas >= 10, 'el visor anota la foto',
    `${visor.anotaciones.split(' ')[0]} tramos de líneas, ${visor.anotaciones.split(' ')[1]} objetos, ${visor.etiquetas} etiquetas a la vista`);
  // las estrellas con nombre, ¿caen sobre las estrellas de vista.jpg? (centroide del brillo)
  const sitio = await pagina.evaluate(async (id) => {
    const { AlmacenOpfs } = await import('/app/almacen.js');
    const { calcularAnotaciones } = await import('/app/anotaciones.js');
    const al = await AlmacenOpfs.abrir();
    const a = JSON.parse(await al.leerTexto(`proyectos/${id}/astrometria.json`));
    const bmp = await createImageBitmap(await al.archivo(`proyectos/${id}/vista.jpg`));
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const cx = cv.getContext('2d');
    cx.drawImage(bmp, 0, 0);
    const px = cx.getImageData(0, 0, bmp.width, bmp.height).data;
    const brillo = (x, y) => px[(y * bmp.width + x) * 4 + 1];
    const fondo = [...Array(2000)].map((_, i) => brillo((i * 7919) % bmp.width, (i * 104729) % bmp.height)).sort((p, q) => p - q)[1000];
    // centroide en un cuadrado de 7 px alrededor del punto (centro del píxel j: j + 0,5)
    const centroide = (x, y) => {
      let s = 0, sx = 0, sy = 0, max = 0;
      for (let j = Math.round(y - 0.5) - 3; j <= Math.round(y - 0.5) + 3; j++)
        for (let i = Math.round(x - 0.5) - 3; i <= Math.round(x - 0.5) + 3; i++) {
          if (i < 0 || j < 0 || i >= bmp.width || j >= bmp.height) continue;
          const b = Math.max(0, brillo(i, j) - fondo);
          s += b; sx += b * (i + 0.5); sy += b * (j + 0.5); max = Math.max(max, b);
        }
      return max > 60 ? Math.hypot(sx / s - x, sy / s - y) : 99;
    };
    const r = calcularAnotaciones(a.wcs, { tamano: a.tamano, vista: [bmp.width, bmp.height] });
    const brillantes = r.objetos.filter((o) => o.tipo === 'estrella' && o.mag < 2.5 && o.x > 5 && o.y > 5 && o.x < bmp.width - 5 && o.y < bmp.height - 5);
    const errores = brillantes.map((o) => centroide(o.x, o.y)).sort((p, q) => p - q);
    // con las filas sin invertir, no tendrían que caer en su sitio
    const alReves = brillantes.map((o) => centroide(o.x, bmp.height - o.y)).sort((p, q) => p - q);
    // el canvas tiene dibujo
    const lienzo = document.getElementById('visor-anotaciones');
    const l = lienzo.getContext('2d').getImageData(0, 0, lienzo.width, lienzo.height).data;
    let pintados = 0;
    for (let i = 3; i < l.length; i += 4) if (l[i]) pintados++;
    return { tamano: [bmp.width, bmp.height], n: brillantes.length, mediana: errores[errores.length >> 1],
      peor: errores[errores.length - 1], alReves: alReves[alReves.length >> 1], pintados, lienzo: lienzo.hidden };
  }, idProyecto);
  ok(sitio.tamano.join('×') === '1000×750' && sitio.n >= 8 && sitio.mediana < 0.5 && sitio.peor < 1.5 && sitio.alReves > 5,
    'las estrellas con nombre caen sobre las de la imagen',
    `${sitio.n} estrellas, error mediano ${sitio.mediana?.toFixed(2)} px y peor ${sitio.peor?.toFixed(2)} px de la vista; con las filas sin invertir, ${sitio.alReves?.toFixed(1)} px`);
  ok(!sitio.lienzo && sitio.pintados > 2000, 'el canvas de anotaciones tiene dibujo', `${sitio.pintados} píxeles`);
  await pagina.screenshot({ path: path.join(carpeta, 'visor-anotado.png'), fullPage: true });
  // apagar las tres capas deja la foto limpia; se recuerda al volver
  for (const c of ['constelaciones', 'objetos', 'estrellas']) await pagina.click(`#visor-capa-${c}`);
  await pagina.waitForSelector('#visor-anotaciones[hidden]', { state: 'attached' });
  await pagina.reload();
  await pagina.waitForSelector('#visor-marco[data-listo="si"]', { timeout: 60_000 });
  await pagina.waitForTimeout(300);
  const apagado = await pagina.evaluate(() => ({
    lienzo: document.getElementById('visor-anotaciones').hidden,
    pulsados: document.querySelectorAll('#visor-capas [aria-pressed="true"]').length,
  }));
  ok(apagado.lienzo && apagado.pulsados === 0, 'capas apagadas y recordadas');
  await pagina.click('#visor-capa-estrellas');
  await pagina.waitForSelector('#visor-anotaciones:not([hidden])', { state: 'attached' });
  ok(true, 'y se vuelven a encender');
  ok(!errores.length, 'sin errores de JavaScript', errores.join(' | '));
} finally {
  await navegador.close();
}
fs.writeFileSync(path.join(carpeta, 'informe.json'), JSON.stringify(informe, null, 1));
if (fallos) { console.log(`${fallos} fallo(s)`); process.exit(1); }
