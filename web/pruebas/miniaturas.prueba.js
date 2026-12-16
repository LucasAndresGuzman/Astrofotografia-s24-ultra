// miniaturas.prueba.js — pruebas del análisis de miniaturas (E5): FITS y vistas previas RAW.
// SPDX-License-Identifier: GPL-3.0-or-later
// Sin DOM: tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
import { formatoDe, datosFits, previaRaw } from '../app/miniaturas.js';
import { fitsImagen, tiffArchivo, jpegFalso, dngConPrevia } from './ficheros-prueba.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function cierto(c, que) { if (!c) throw new Error(que); }
const px = (d, x, y) => [...d.rgba.subarray((y * d.ancho + x) * 4, (y * d.ancho + x) * 4 + 3)];
const bytesDe = async (blob) => [...new Uint8Array(await blob.arrayBuffer())];

const casos = {
  'formatos'() {
    igual(['a.fit', 'b.FITS', 'c.fts', 'd.jpeg', 'e.JPG', 'f.tif', 'g.dng', 'h.CR3', 'sin'].map(formatoDe),
      ['FITS', 'FITS', 'FITS', 'JPG', 'JPG', 'TIFF', 'DNG', 'CR3', ''], 'formatos');
  },

  async 'FITS de 16 bits: reduce, estira y pone la fila 0 abajo'() {
    // 64×48, fondo 1000 con algo de ruido fijo, estrella en (0,0) de FITS (abajo a la izquierda)
    const f = fitsImagen('a.fits', { w: 64, h: 48, valor: (x, y) => (x < 2 && y < 2 ? 60000 : 1000 + ((x * 7 + y * 13) % 11)) });
    const d = await datosFits(f, 32);
    igual([d.ancho, d.alto, d.canales], [32, 24, 1], 'paso 2: 32×24');
    igual(px(d, 0, 23), [255, 255, 255], 'la estrella, abajo a la izquierda');
    const fondo = px(d, 20, 5)[0];
    cierto(fondo > 20 && fondo < 110, `fondo hacia 0,25 (64): ${fondo}`);
    const g = await datosFits(fitsImagen('b.fits', { w: 64, h: 48, valor: (x, y) => (x < 2 && y < 2 ? 60000 : 1000 + ((x * 7 + y * 13) % 11)), tarjetas: { ROWORDER: 'TOP-DOWN' } }), 32);
    igual(px(g, 0, 0), [255, 255, 255], 'ROWORDER TOP-DOWN: arriba');
  },

  async 'FITS en color de 32 bits flotantes'() {
    const f = fitsImagen('c.fits', { w: 40, h: 30, canales: 3, bitpix: -32,
      // nebulosa tenue y rojiza sobre fondo con ruido: el estirado enlazado conserva el color
      valor: (x, y, k) => (x > 30 && y > 20 ? [0.075, 0.062, 0.056][k] : 0.05) + 0.004 * (((x * 7 + y * 3 + k) % 5) / 4) });
    const d = await datosFits(f, 64);
    igual([d.ancho, d.alto, d.canales], [40, 30, 3], 'ya cabe en 64: sin reducir');
    const [r, g, b] = px(d, 36, 3);  // zona roja (x > 30, y > 20 en FITS): arriba a la derecha tras voltear
    cierto(r > 150 && r > g + 10 && g > b + 10, `cada plano en su canal (rojo > verde > azul): ${[r, g, b]}`);
    // fondo: la media de una zona (cada píxel lleva el ruido sintético de su canal)
    const media = [0, 1, 2].map((k) => {
      let s = 0;
      for (let y = 15; y < 25; y++) for (let x = 2; x < 12; x++) s += px(d, x, y)[k];
      return Math.round(s / 100);
    });
    cierto(Math.max(...media) - Math.min(...media) <= 12 && media[0] < 110, `fondo gris y oscuro: ${media}`);
  },

  async 'FITS con mosaico Bayer: la media 2×2 lo borra'() {
    const f = fitsImagen('bayer.fits', { w: 80, h: 60, valor: (x, y) => ((x + y) % 2 ? 3000 : 1000) + (x === 40 && y === 30 ? 50000 : 0) });
    const d = await datosFits(f, 40);
    const fila = Array.from({ length: 10 }, (_, x) => px(d, x + 2, 3)[0]);
    cierto(Math.max(...fila) - Math.min(...fila) <= 1, `fondo liso, sin cuadros: ${fila}`);
  },

  async 'FITS sin imagen, cortado o que no es FITS'() {
    igual(await datosFits(fitsImagen('v.fits', { w: 0, h: 0, valor: () => 0 })), null, 'NAXIS1 = 0');
    const entero = fitsImagen('x.fits', { w: 100, h: 100, valor: () => 5 });
    igual(await datosFits(new File([entero.slice(0, 2880 + 5000)], 'x.fits')), null, 'cortado');
    igual(await datosFits(new File(['hola'.repeat(1000)], 'x.fits')), null, 'no es FITS');
    const plano = await datosFits(fitsImagen('p.fits', { w: 8, h: 8, valor: () => 1234 }));
    igual(px(plano, 0, 0), [0, 0, 0], 'imagen plana: negra, sin dividir entre cero');
  },

  async 'DNG de móvil: vista previa JPEG del SubIFD (no el RAW) y orientación'() {
    const jpeg = jpegFalso(9000, 3);
    const p = await previaRaw(dngConPrevia('a.dng', { jpeg, orientacion: 6 }));
    igual(p.orientacion, 6, 'orientación de IFD0');
    igual(await bytesDe(p.jpeg), [...jpeg], 'la vista previa entera, no el RAW CFA');
    igual(p.jpeg.type, 'image/jpeg', 'tipo');
    // big-endian ("MM"), como algunas cámaras
    const q = await previaRaw(dngConPrevia('b.dng', { jpeg, le: false }));
    igual(await bytesDe(q.jpeg), [...jpeg], 'big-endian');
  },

  async 'DNG con solo miniatura RGB sin comprimir'() {
    const ancho = 160, alto = 120, datos = new Uint8Array(ancho * alto * 3);
    for (let i = 0; i < ancho * alto; i++) datos.set([i % 256, 100, 200], i * 3);
    const p = await previaRaw(dngConPrevia('c.dng', { rgb: { ancho, alto, datos } }));
    igual([p.ancho, p.alto, p.rgba.length], [160, 120, 160 * 120 * 4], 'tamaño');
    igual([...p.rgba.subarray(4 * 5, 4 * 6)], [5, 100, 200, 255], 'píxel 5');
  },

  async 'CR2/NEF/ARW: JPEG por 0x201/0x202 y la más pequeña útil'() {
    const grande = jpegFalso(50000, 9), mediana = jpegFalso(12000, 8), juguete = jpegFalso(1500, 7);
    const f = tiffArchivo('a.cr2', [
      { entradas: [[0x103, 3, 6], [0x111, 4, { datos: grande }]] },
      { entradas: [[0x201, 4, { datos: juguete }]] },
      { entradas: [[0x201, 4, { datos: mediana }]] },
    ]);
    igual((await bytesDe((await previaRaw(f)).jpeg)).length, 12000, 'la de 12 kB: ni la de juguete ni la grande');
  },

  async 'RAF, RW2 y formatos sin vista previa'() {
    const jpeg = jpegFalso(7000, 5);
    const cab = new Uint8Array(100);
    cab.set([...'FUJIFILMCCD-RAW 0201'].map((c) => c.charCodeAt(0)));
    new DataView(cab.buffer).setUint32(84, 100);
    new DataView(cab.buffer).setUint32(88, jpeg.length);
    igual(await bytesDe((await previaRaw(new File([cab, jpeg], 'a.raf'))).jpeg), [...jpeg], 'RAF');
    // RW2: magia 0x55 y JpgFromRaw (0x2E) como bytes del propio tag
    const rw2 = tiffArchivo('a.rw2', [{ entradas: [[0x100, 4, 10]] }], { magia: 0x55 });
    const b = new Uint8Array(await rw2.arrayBuffer());
    const dv = new DataView(b.buffer);
    // se cambia la entrada 0x100 por 0x2E (tipo UNDEFINED) que apunta a la JPEG añadida al final
    const ifd = dv.getUint32(4, true);
    dv.setUint16(ifd + 2, 0x2e, true); dv.setUint16(ifd + 4, 7, true);
    dv.setUint32(ifd + 6, jpeg.length, true); dv.setUint32(ifd + 10, b.length, true);
    igual(await bytesDe((await previaRaw(new File([b, jpeg], 'a.rw2'))).jpeg), [...jpeg], 'RW2');
    const cr3 = new Uint8Array(64); cr3.set([0, 0, 0, 24, ...'ftypcrx '].map((c) => (typeof c === 'string' ? c.charCodeAt(0) : c)));
    igual(await previaRaw(new File([cr3], 'a.cr3')), null, 'CR3: sin vista previa (por ahora)');
    igual(await previaRaw(new File([new Uint8Array(4000)], 'ceros.dng')), null, 'archivo de ceros');
    // vista previa que apunta fuera del archivo: se ignora sin fallar
    const roto = tiffArchivo('r.nef', [{ entradas: [[0x201, 4, 999999], [0x202, 4, 5000]] }]);
    igual(await previaRaw(roto), null, 'offset fuera del archivo');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, fn] of Object.entries(casos)) {
    try { await fn(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
