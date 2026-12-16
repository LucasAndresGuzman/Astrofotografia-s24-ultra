// ficheros-prueba.js — archivos sintéticos para las pruebas de miniaturas (E5): FITS y
// TIFF/DNG con vistas previas. Sirven en Node y en el navegador.
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * FITS con imagen: w×h (×canales), valor(x, y, canal) con la fila 0 abajo (FITS).
 * bitpix 16 (con BZERO 32768, como las cámaras), -32 u 8. tarjetas extra: {CLAVE: valor}.
 */
export function fitsImagen(nombre, { w, h, canales = 1, bitpix = 16, valor, tarjetas = {} }) {
  const t = (c, v) => (c.padEnd(8) + '= ' + v).padEnd(80);
  const num = (v) => String(v).padStart(20);
  let cab = t('SIMPLE', num('T')) + t('BITPIX', num(bitpix)) + t('NAXIS', num(canales > 1 ? 3 : 2)) +
    t('NAXIS1', num(w)) + t('NAXIS2', num(h)) + (canales > 1 ? t('NAXIS3', num(canales)) : '');
  if (bitpix === 16) cab += t('BZERO', num(32768)) + t('BSCALE', num(1));
  for (const [c, v] of Object.entries(tarjetas)) cab += t(c, typeof v === 'string' ? `'${v.padEnd(8)}'` : num(v));
  cab += 'END'.padEnd(80);
  cab = cab.padEnd(Math.ceil(cab.length / 2880) * 2880);
  const bpp = Math.abs(bitpix) / 8;
  const datos = new DataView(new ArrayBuffer(Math.ceil((w * h * canales * bpp) / 2880) * 2880));
  for (let k = 0; k < canales; k++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = valor(x, y, k), i = ((k * h + y) * w + x) * bpp;
        if (bitpix === 16) datos.setInt16(i, Math.max(0, Math.min(65535, Math.round(v))) - 32768);
        else if (bitpix === -32) datos.setFloat32(i, v);
        else datos.setUint8(i, Math.max(0, Math.min(255, Math.round(v))));
      }
  return new File([cab, datos], nombre);
}

/**
 * TIFF (y DNG, CR2, NEF…) a partir de una cadena de IFD:
 *   ifd = {entradas: [[tag, tipo, valores]], sub: [ifd…]}
 * con tipo 3 (SHORT) o 4 (LONG). Valores especiales:
 *   [0x111, 4, {datos: Uint8Array}]  tira de imagen (0x117 con su tamaño se añade solo)
 *   [0x201, 4, {datos: Uint8Array}]  JPEG (0x202 se añade solo)
 * Los SubIFD van en 0x14A. le: little-endian ("II") o big-endian ("MM").
 */
export function tiffArchivo(nombre, cadena, { le = true, magia = 42 } = {}) {
  let buf = new Uint8Array(1 << 16), fin = 8;
  const crecer = (n) => {
    if (fin + n <= buf.length) return;
    const b = new Uint8Array(Math.max(buf.length * 2, fin + n));
    b.set(buf);
    buf = b;
  };
  const dv = () => new DataView(buf.buffer);
  const reservar = (n) => { crecer(n); const o = fin; fin += n; if (fin % 2) fin++; return o; };
  const poner = (bytes) => { const o = reservar(bytes.length); buf.set(bytes, o); return o; };

  function escribirIfd(ifd) {
    const entradas = [];
    for (const [tag, tipo, v] of ifd.entradas) {
      if (v?.datos) {
        entradas.push([tag, 4, { blob: v.datos }]);
        entradas.push([tag === 0x111 ? 0x117 : 0x202, 4, [v.datos.length]]);
      } else entradas.push([tag, tipo, Array.isArray(v) ? v : [v]]);
    }
    if (ifd.sub?.length) entradas.push([0x14a, 4, { sub: ifd.sub }]);
    entradas.sort((a, b) => a[0] - b[0]);
    const off = reservar(2 + entradas.length * 12 + 4);
    dv().setUint16(off, entradas.length, le);
    const pendientes = [];
    entradas.forEach(([tag, tipo, v], i) => {
      const e = off + 2 + i * 12;
      dv().setUint16(e, tag, le);
      dv().setUint16(e + 2, tipo, le);
      if (v.blob) { dv().setUint32(e + 4, 1, le); pendientes.push(() => dv().setUint32(e + 8, poner(v.blob), le)); return; }
      if (v.sub) {
        dv().setUint32(e + 4, v.sub.length, le);
        pendientes.push(() => {
          const offs = v.sub.map(escribirIfd);
          if (offs.length === 1) dv().setUint32(e + 8, offs[0], le);
          else { const o = reservar(offs.length * 4); offs.forEach((x, j) => dv().setUint32(o + j * 4, x, le)); dv().setUint32(e + 8, o, le); }
        });
        return;
      }
      const tam = tipo === 3 ? 2 : 4;
      dv().setUint32(e + 4, v.length, le);
      const escribir = (base) => v.forEach((x, j) => (tam === 2 ? dv().setUint16(base + j * 2, x, le) : dv().setUint32(base + j * 4, x, le)));
      if (v.length * tam <= 4) escribir(e + 8);
      else pendientes.push(() => { const o = reservar(v.length * tam); escribir(o); dv().setUint32(e + 8, o, le); });
    });
    for (const p of pendientes) p();
    return off;
  }

  buf[0] = buf[1] = le ? 0x49 : 0x4d;
  dv().setUint16(2, magia, le);
  let anterior = 4;
  for (const ifd of cadena) {
    const off = escribirIfd(ifd);
    dv().setUint32(anterior === 4 ? 4 : anterior, off, le);
    // el "siguiente IFD" va justo tras las entradas
    anterior = off + 2 + dv().getUint16(off, le) * 12;
  }
  return new File([buf.slice(0, fin)], nombre);
}

/** JPEG falso (marcas de inicio y fin y relleno): para probar el análisis sin decodificar. */
export function jpegFalso(n = 6000, relleno = 7) {
  const b = new Uint8Array(n).fill(relleno);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  b.set([0xff, 0xd9], n - 2);
  return b;
}

/**
 * DNG como los de un móvil: IFD0 con miniatura RGB de 8 bits sin comprimir y orientación, y
 * SubIFD con el RAW (CFA, JPEG sin pérdida) y con una vista previa JPEG.
 */
export function dngConPrevia(nombre, { jpeg, rgb, le = true, orientacion = 1 } = {}) {
  const ifd0 = { entradas: [[0xfe, 4, 1], [0x112, 3, orientacion]], sub: [] };
  if (rgb) {
    ifd0.entradas.push([0x100, 4, rgb.ancho], [0x101, 4, rgb.alto], [0x102, 3, [8, 8, 8]], [0x103, 3, 1],
      [0x106, 3, 2], [0x111, 4, { datos: rgb.datos }], [0x115, 3, 3]);
  }
  ifd0.sub.push({ entradas: [[0xfe, 4, 0], [0x100, 4, 4000], [0x101, 4, 3000], [0x103, 3, 7], [0x106, 3, 32803],
    [0x111, 4, { datos: jpegFalso(5000, 1) }]] });  // RAW: "JPEG" sin pérdida, no es vista previa
  if (jpeg) ifd0.sub.push({ entradas: [[0xfe, 4, 1], [0x103, 3, 7], [0x106, 3, 6], [0x111, 4, { datos: jpeg }]] });
  return tiffArchivo(nombre, [ifd0], { le });
}
