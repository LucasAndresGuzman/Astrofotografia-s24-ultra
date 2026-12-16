// miniaturas.js — miniaturas de las tomas de un proyecto (E5), sin el motor.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Se calculan en JavaScript leyendo solo lo necesario del archivo (Blob.slice), así salen en
// milisegundos aunque el motor wasm no haya cargado:
//   FITS          una fila de cada N, con media 2×2 (así el mosaico Bayer de una toma en color
//                 sin revelar no se ve a cuadros) y estirado automático como el de Siril
//                 (mediana y MAD → función de tonos medios con fondo en 0,25)
//   RAW de cámara la vista previa que lleva dentro: DNG, CR2, NEF, ARW, PEF y demás TIFF (IFD0,
//                 cadena de IFD y SubIFD: JPEG o RGB de 8 bits sin comprimir), RW2 (JpgFromRaw)
//                 y RAF (JPEG de la cabecera). CR3 y ORF: sin vista previa por ahora.
//   JPEG y PNG    el navegador
// Las funciones de análisis (datosFits, previaRaw) no usan el DOM: se prueban en Node.

export function formatoDe(nombre) {
  const e = /\.([^.]+)$/.exec(nombre)?.[1].toLowerCase() ?? '';
  if (['fit', 'fits', 'fts'].includes(e)) return 'FITS';
  if (e === 'jpeg') return 'JPG';
  if (e === 'tif') return 'TIFF';
  return e.toUpperCase();
}

const leer = async (blob, desde, n) => new DataView(await blob.slice(desde, desde + n).arrayBuffer());

// ── FITS ─────────────────────────────────────────────────────────────────────

/** Cabecera del primer HDU: {tarjetas, inicioDatos} o null si no es FITS. */
async function cabeceraConDatos(blob) {
  const tarjetas = {};
  for (let bloque = 0; bloque < 40; bloque++) {
    const v = new Uint8Array((await leer(blob, bloque * 2880, 2880)).buffer);
    if (v.length < 2880) return null;
    for (let i = 0; i < 2880; i += 80) {
      const t = String.fromCharCode(...v.subarray(i, i + 80));
      const clave = t.slice(0, 8).trim();
      if (bloque === 0 && i === 0 && clave !== 'SIMPLE') return null;
      if (clave === 'END') return { tarjetas, inicioDatos: (bloque + 1) * 2880 };
      if (t.slice(8, 10) === '= ') {
        const m = /^\s*'((?:[^']|'')*)'/.exec(t.slice(10));
        tarjetas[clave] = m ? m[1].replace(/''/g, "'").trim() : t.slice(10).split('/')[0].trim();
      }
    }
  }
  return null;
}

/**
 * Imagen reducida de un FITS: {ancho, alto, canales, rgba: Uint8ClampedArray} con lado mayor
 * ≤ lado, ya estirada, con la fila 0 arriba como la muestra Siril. null si no hay imagen.
 */
export async function datosFits(blob, lado = 192) {
  const c = await cabeceraConDatos(blob);
  if (!c) return null;
  const n = (k, d) => (c.tarjetas[k] === undefined ? d : Number(c.tarjetas[k]));
  const bitpix = n('BITPIX', 0), naxis = n('NAXIS', 0);
  const w = n('NAXIS1', 0), h = n('NAXIS2', 0), canales = naxis >= 3 ? n('NAXIS3', 1) : 1;
  if (naxis < 2 || !w || !h || ![8, 16, 32, -32, -64].includes(bitpix) || ![1, 3].includes(canales)) return null;
  const bz = n('BZERO', 0), bs = n('BSCALE', 1);
  const bpp = Math.abs(bitpix) / 8;
  const paso = Math.max(1, Math.ceil(Math.max(w, h) / lado));
  const ow = Math.max(1, Math.floor(w / paso)), oh = Math.max(1, Math.floor(h / paso));
  const dos = w >= 2 && h >= 2;  // media 2×2: borra el mosaico Bayer
  const valor = (dv, i) => {
    switch (bitpix) {
      case 8: return dv.getUint8(i);
      case 16: return dv.getInt16(i);
      case 32: return dv.getInt32(i);
      case -32: return dv.getFloat32(i);
      default: return dv.getFloat64(i);
    }
  };
  const datos = new Float32Array(ow * oh * canales);
  for (let k = 0; k < canales; k++)
    for (let y = 0; y < oh; y++) {
      const fy = Math.min(y * paso, h - (dos ? 2 : 1));
      const fila = await leer(blob, c.inicioDatos + ((k * h + fy) * w) * bpp, w * bpp * (dos ? 2 : 1));
      if (fila.byteLength < w * bpp * (dos ? 2 : 1)) return null;  // archivo cortado
      for (let x = 0; x < ow; x++) {
        const fx = Math.min(x * paso, w - (dos ? 2 : 1));
        let v = valor(fila, fx * bpp);
        if (dos) v = (v + valor(fila, (fx + 1) * bpp) + valor(fila, (w + fx) * bpp) + valor(fila, (w + fx + 1) * bpp)) / 4;
        datos[(k * oh + y) * ow + x] = bz + bs * v;
      }
    }
  const arribaAbajo = String(c.tarjetas.ROWORDER ?? '').toUpperCase() === 'TOP-DOWN';
  return { ancho: ow, alto: oh, canales, rgba: estirar(datos, ow, oh, canales, !arribaAbajo) };
}

function mediana(v) {
  const o = Float32Array.from(v.filter(Number.isFinite)).sort();
  return o.length ? o[o.length >> 1] : 0;
}

/** Estirado enlazado (los tres canales igual) a 8 bits; voltear: fila 0 abajo (FITS). */
export function estirar(datos, w, h, canales, voltear) {
  const med = mediana(datos);
  const mad = mediana(datos.map((x) => Math.abs(x - med))) * 1.4826;
  let min = Infinity, max = -Infinity;
  for (const x of datos) if (Number.isFinite(x)) { if (x < min) min = x; if (x > max) max = x; }
  const c0 = Math.max(min, med - 2.8 * mad);  // sombras: 2,8 MAD bajo el fondo
  const rango = max - c0;
  const xm = rango > 0 ? (med - c0) / rango : 0.5;
  // tonos medios: la mediana (el fondo del cielo) queda en 0,25, como el autostretch de Siril
  const m = xm > 0 && xm < 1 ? (xm * (0.25 - 1)) / (2 * xm * 0.25 - xm - 0.25) : 0.5;
  const mtf = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : ((m - 1) * x) / ((2 * m - 1) * x - m));
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const fy = voltear ? h - 1 - y : y;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) {
        const v = datos[((canales === 3 ? k : 0) * h + fy) * w + x];
        rgba[o + k] = rango > 0 && Number.isFinite(v) ? Math.round(mtf((v - c0) / rango) * 255) : 0;
      }
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

// ── RAW de cámara ────────────────────────────────────────────────────────────

const TAM_TIPO = { 1: 1, 2: 1, 3: 2, 4: 4, 6: 1, 7: 1, 8: 2, 9: 4, 13: 4, 16: 8 };

/** Las entradas de un IFD TIFF: Map(tag → [valores]) y el siguiente IFD. */
async function leerIfd(blob, off, le) {
  const cab = await leer(blob, off, 2);
  if (cab.byteLength < 2) return null;
  const n = cab.getUint16(0, le);
  if (n === 0 || n > 1000) return null;
  const dv = await leer(blob, off + 2, n * 12 + 4);
  if (dv.byteLength < n * 12 + 4) return null;
  const tags = new Map();
  for (let i = 0; i < n; i++) {
    const e = i * 12;
    const tag = dv.getUint16(e, le), tipo = dv.getUint16(e + 2, le), cuenta = dv.getUint32(e + 4, le);
    const tam = TAM_TIPO[tipo];
    if (!tam || cuenta === 0) continue;
    // solo hacen falta números (offsets, tamaños, tipos); los vectores largos se acortan
    const leidos = Math.min(cuenta, 64);
    const datos = tam * cuenta <= 4 ? new DataView(dv.buffer, e + 8, 4) : await leer(blob, dv.getUint32(e + 8, le), tam * leidos);
    const v = [];
    for (let j = 0; j < leidos && (j + 1) * tam <= datos.byteLength; j++)
      v.push(tam === 1 ? datos.getUint8(j) : tam === 2 ? datos.getUint16(j * 2, le) : datos.getUint32(j * 4, le));
    tags.set(tag, { v, cuenta, desplazamiento: tam * cuenta <= 4 ? null : dv.getUint32(e + 8, le) });
  }
  return { tags, siguiente: dv.getUint32(n * 12, le) };
}

/**
 * Vista previa que lleva dentro un RAW. → {jpeg: Blob, orientacion} o
 * {ancho, alto, rgba, orientacion} (RGB de 8 bits sin comprimir), o null.
 */
export async function previaRaw(blob) {
  const cab = new Uint8Array((await leer(blob, 0, 96)).buffer);
  if (cab.length < 16) return null;
  const texto = String.fromCharCode(...cab.subarray(0, 16));
  if (texto.startsWith('FUJIFILMCCD-RAW')) {  // RAF: JPEG en la cabecera
    const dv = new DataView(cab.buffer);
    const off = dv.getUint32(84), lon = dv.getUint32(88);
    return lon ? { jpeg: blob.slice(off, off + lon, 'image/jpeg'), orientacion: 1 } : null;
  }
  const le = cab[0] === 0x49 && cab[1] === 0x49;
  if (!le && !(cab[0] === 0x4d && cab[1] === 0x4d)) return null;
  const magia = new DataView(cab.buffer).getUint16(2, le);
  if (![42, 0x55].includes(magia)) return null;  // TIFF/DNG/CR2/NEF/ARW/PEF o RW2
  const jpegs = [], rgbs = [];
  let orientacion = 1;
  const vistos = new Set();
  async function recorrer(off, profundidad) {
    for (let i = 0; off && i < 8 && !vistos.has(off); i++) {
      vistos.add(off);
      const ifd = await leerIfd(blob, off, le);
      if (!ifd) return;
      const t = (tag) => ifd.tags.get(tag)?.v;
      if (profundidad === 0 && i === 0 && t(0x112)) orientacion = t(0x112)[0];
      // JPEG por offset y tamaño (0x201/0x202) o RW2 (0x2E, datos en el propio tag)
      if (t(0x201) && t(0x202)) jpegs.push([t(0x201)[0], t(0x202)[0]]);
      const rw2 = ifd.tags.get(0x2e);
      if (rw2?.desplazamiento) jpegs.push([rw2.desplazamiento, rw2.cuenta]);
      // NewSubFileType: bit 0 = imagen reducida (vista previa)
      const comp = t(0x103)?.[0], foto = t(0x106)?.[0], sub = t(0xfe)?.[0] ?? 0;
      const tiras = t(0x111), bytes = t(0x117);
      // las imágenes CFA o lineales son el RAW en sí (JPEG sin pérdida que el navegador no lee)
      const esRaw = foto === 32803 || foto === 34892;
      if (tiras && bytes && !esRaw) {
        if ((comp === 6 || comp === 7) && tiras.length === 1) jpegs.push([tiras[0], bytes[0]]);
        else if (comp === 1 && foto === 2 && t(0x115)?.[0] === 3 && (t(0x102)?.[0] ?? 8) === 8 && t(0x100) && t(0x101))
          rgbs.push({ ancho: t(0x100)[0], alto: t(0x101)[0], tiras, bytes, previa: (sub & 1) === 1 });
      }
      for (const subifd of t(0x14a) ?? []) await recorrer(subifd, profundidad + 1);
      off = ifd.siguiente;
    }
  }
  await recorrer(new DataView(cab.buffer).getUint32(4, le), 0);
  // la JPEG más pequeña que no sea una miniatura de juguete: decodifica rápido y sobra
  const validos = [];
  for (const [off, lon] of jpegs) {
    if (!lon || off + lon > blob.size) continue;
    const m = new Uint8Array((await leer(blob, off, 3)).buffer);
    if (m[0] === 0xff && m[1] === 0xd8 && m[2] === 0xff) validos.push([off, lon]);
  }
  validos.sort((a, b) => a[1] - b[1]);
  const elegido = validos.find(([, lon]) => lon >= 4000) ?? validos.at(-1);
  if (elegido) return { jpeg: blob.slice(elegido[0], elegido[0] + elegido[1], 'image/jpeg'), orientacion };
  // RGB: la más pequeña que llegue a 128 px (si no, la mayor); una TIFF de 24 MP no se lee
  rgbs.sort((a, b) => a.ancho - b.ancho);
  const rgb = rgbs.find((r) => r.ancho >= 128) ?? rgbs.at(-1);
  if (rgb && rgb.ancho * rgb.alto * 3 <= 64e6) {
    const partes = await Promise.all(rgb.tiras.map((o, i) => blob.slice(o, o + rgb.bytes[i]).arrayBuffer()));
    const src = new Uint8Array(await new Blob(partes).arrayBuffer());
    if (src.length < rgb.ancho * rgb.alto * 3) return null;
    const rgba = new Uint8ClampedArray(rgb.ancho * rgb.alto * 4);
    for (let p = 0, q = 0; p < rgba.length; p += 4, q += 3) {
      rgba[p] = src[q]; rgba[p + 1] = src[q + 1]; rgba[p + 2] = src[q + 2]; rgba[p + 3] = 255;
    }
    return { ancho: rgb.ancho, alto: rgb.alto, rgba, orientacion };
  }
  return null;
}

// ── Miniatura para la interfaz ───────────────────────────────────────────────

const RAW = /\.(dng|cr2|nef|arw|pef|rw2|raf|orf|cr3|tiff?)$/i;

/**
 * → {bitmap: ImageBitmap, orientacion} o {error} si no se pudo (formato sin vista previa,
 * archivo vacío…). Solo en el navegador (createImageBitmap).
 */
export async function miniatura(archivo, lado = 192) {
  try {
    if (/\.(jpe?g|png)$/i.test(archivo.name)) return { bitmap: await createImageBitmap(archivo), orientacion: 1 };
    if (/\.(fits?|fts)$/i.test(archivo.name)) {
      const d = await datosFits(archivo, lado);
      if (!d) return { error: 'sin imagen' };
      return { bitmap: await createImageBitmap(new ImageData(d.rgba, d.ancho, d.alto)), orientacion: 1 };
    }
    if (RAW.test(archivo.name)) {
      const p = await previaRaw(archivo);
      if (!p) return { error: 'sin vista previa' };
      const bitmap = p.jpeg ? await createImageBitmap(p.jpeg) : await createImageBitmap(new ImageData(p.rgba, p.ancho, p.alto));
      return { bitmap, orientacion: p.orientacion };
    }
    return { error: 'formato' };
  } catch (e) {
    return { error: e.message };
  }
}

/** Dibuja la miniatura cubriendo el lienzo (recorte centrado) y respetando la orientación EXIF. */
export function dibujar(lienzo, { bitmap, orientacion = 1 }) {
  const g = lienzo.getContext('2d');
  const W = lienzo.width, H = lienzo.height;
  const girada = [5, 6, 7, 8].includes(orientacion);
  const bw = girada ? bitmap.height : bitmap.width, bh = girada ? bitmap.width : bitmap.height;
  const esc = Math.max(W / bw, H / bh);
  g.save();
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2);
  if (orientacion === 3) g.rotate(Math.PI);
  else if (orientacion === 6) g.rotate(Math.PI / 2);
  else if (orientacion === 8) g.rotate(-Math.PI / 2);
  g.scale(esc, esc);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  g.restore();
}
