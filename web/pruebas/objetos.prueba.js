// objetos.prueba.js — pruebas de la búsqueda de objetos del cielo y de la cámara del EXIF (G2b).
// tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { buscarObjetos, objetoPorClave, normalizar } from '../app/objetos.js';
import { OBJETOS } from '../app/objetos-cielo.js';
import { datosCamara } from '../app/exif.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
const titulos = (q, op) => buscarObjetos(q, op).map((o) => o.titulo);
const primero = (q, op) => buscarObjetos(q, op)[0]?.titulo;

/** TIFF mínimo: IFD0 (marca, modelo, puntero al EXIF) e IFD EXIF con las focales. */
function tiff({ le = true, marca, modelo, focal35, focal, focalComoIfd0 = false }) {
  const b = new DataView(new ArrayBuffer(512));
  b.setUint16(0, le ? 0x4949 : 0x4d4d); b.setUint16(2, 42, le); b.setUint32(4, 8, le);
  let datos = 300;   // texto y racionales, más allá de los IFD
  const ascii = (t) => { const o = datos; for (const [i, c] of [...t].entries()) b.setUint8(o + i, c.charCodeAt(0)); b.setUint8(o + t.length, 0); datos += t.length + 2; return o; };
  const ifd = (off, entradas) => {
    b.setUint16(off, entradas.length, le);
    entradas.forEach(([tag, tipo, cuenta, v], i) => {
      const e = off + 2 + i * 12;
      b.setUint16(e, tag, le); b.setUint16(e + 2, tipo, le); b.setUint32(e + 4, cuenta, le);
      if (tipo === 3) b.setUint16(e + 8, v, le); else b.setUint32(e + 8, v, le);
    });
    b.setUint32(off + 2 + entradas.length * 12, 0, le);
  };
  const focales = [];
  if (focal35) focales.push([0xa405, 3, 1, focal35]);
  if (focal) { const o = datos; b.setUint32(o, Math.round(focal * 100), le); b.setUint32(o + 4, 100, le); datos += 8; focales.push([0x920a, 5, 1, o]); }
  const e0 = [];
  if (marca) e0.push([0x10f, 2, marca.length + 1, ascii(marca)]);
  if (modelo) e0.push([0x110, 2, modelo.length + 1, ascii(modelo)]);
  if (focalComoIfd0) e0.push(...focales);
  else if (focales.length) e0.push([0x8769, 4, 1, 150]);
  ifd(8, e0);
  if (!focalComoIfd0 && focales.length) ifd(150, focales);
  return new Uint8Array(b.buffer, 0, datos);
}
/** JPEG: SOI, un APP0, APP1 «Exif» con el TIFF y el principio de los datos. */
function jpeg(t) {
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const lon = t.length + 8;
  return new Uint8Array([0xff, 0xd8, ...app0, 0xff, 0xe1, lon >> 8, lon & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...t, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
}

export async function ejecutar() {
  const casos = [
    ['lista generada de los datos de Siril', () => {
      const n = (tipo) => OBJETOS.filter((o) => o[0] === tipo).length;
      igual([n('m'), n('c')], [110, 88], 'Messier y constelaciones');
      if (n('e') < 300 || n('o') < 15) throw new Error(`pocas estrellas u otros: ${n('e')}, ${n('o')}`);
      for (const o of OBJETOS) if (!(o[4] >= 0 && o[4] < 360 && o[5] >= -90 && o[5] <= 90)) throw new Error(`coordenadas: ${o}`);
    }],
    ['normalizar lo que se escribe', () => {
      igual(normalizar('Nebulosa de Orión'), 'nebulosa de orion', 'acentos');
      igual(normalizar('M 42'), 'm42', 'M 42'); igual(normalizar('NGC 224'), 'ngc224', 'NGC');
      igual(normalizar('α¹ Cru'), 'alfa cru', 'griegas');
    }],
    ['buscar en español', () => {
      igual(primero('m42'), 'M42 · Nebulosa de Orión', 'm42'); igual(primero('M 42'), 'M42 · Nebulosa de Orión', 'M 42');
      igual(titulos('orion', { max: 3 }), ['Orión', 'M42 · Nebulosa de Orión', 'Tres Marías'], 'orion');
      igual(primero('cruz del sur'), 'Cruz del Sur', 'constelación'); igual(primero('sirio'), 'Sirio', 'estrella en español');
      igual(primero('sirius'), 'Sirio', 'por su nombre de Siril'); igual(primero('pleyades'), 'M45 · Pléyades', 'sin acento');
      igual(primero('alfa centauri'), 'Alfa Centauri', 'Alfa Centauri'); igual(primero('α Ori'), 'Betelgeuse', 'Bayer');
      igual(primero('ngc 224'), 'M31 · Galaxia de Andrómeda', 'NGC'); igual(primero('acrux'), 'Acrux', 'sin nombre en Siril');
      igual(titulos('magallanes'), ['Gran Nube de Magallanes', 'Pequeña Nube de Magallanes'], 'Magallanes');
      igual(primero('nebulosa orion'), 'M42 · Nebulosa de Orión', 'palabras sueltas');
      igual(buscarObjetos('o'), [], 'una letra'); igual(buscarObjetos('zzzz'), [], 'nada');
      igual(buscarObjetos('orion', { max: 20 }).length <= 20, true, 'máximo');
    }],
    ['buscar en inglés y recuperar el elegido', () => {
      igual(titulos('orion', { idioma: 'en', max: 2 }), ['Orion', 'M42 · Orion nebula'], 'inglés');
      const o = buscarObjetos('betelgeuse')[0];
      igual([o.clave, o.tipo, o.ra, o.dec], ['e:Betelgeuse', 'estrella', 88.7929, 7.4071], 'ficha');
      igual(objetoPorClave('m:M45').titulo, 'M45 · Pléyades', 'por clave');
      igual(objetoPorClave('c:Crux', 'en').titulo, 'Crux', 'constelación en inglés (nombre latino)');
      igual(objetoPorClave('x:nada'), null, 'clave desconocida');
    }],
    ['cámara del EXIF: JPEG y DNG', async () => {
      const j = jpeg(tiff({ marca: 'samsung', modelo: 'SM-S928B', focal35: 23, focal: 6.3 }));
      igual(await datosCamara(new Blob([j])), { marca: 'samsung', modelo: 'SM-S928B', focal35: 23, focal: 6.3 }, 'JPEG');
      const d = tiff({ le: false, modelo: 'SM-S928B', focal35: 111 });
      igual(await datosCamara(new Blob([d])), { modelo: 'SM-S928B', focal35: 111 }, 'DNG big-endian');
      igual(await datosCamara(new Blob([tiff({ focal35: 67, focalComoIfd0: true })])), { focal35: 67 }, 'focal en el IFD0');
      igual(await datosCamara(new Blob([jpeg(tiff({ marca: 'x' })).slice(0, 2), new Uint8Array([0xff, 0xda, 0, 2])])), null, 'JPEG sin EXIF');
      igual(await datosCamara(new Blob([new Uint8Array([1, 2, 3])])), null, 'basura');
      igual(await datosCamara(new Blob([jpeg(tiff({ marca: 'x' })).slice(0, 40)])), null, 'cortado');
    }],
  ];
  const r = [];
  for (const [nombre, f] of casos) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
