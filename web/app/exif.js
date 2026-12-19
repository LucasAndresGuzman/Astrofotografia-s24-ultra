// exif.js — la cámara de una foto, para la escala de la astrometría (G2b).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// datosCamara(blob) → {focal35, focal, marca, modelo} (lo que haya) o null.
//   focal35: FocalLengthIn35mmFilm (0xA405), la focal equivalente en 35 mm que escriben los
//   móviles en JPEG y DNG; focal: FocalLength (0x920A), la real, en mm.
// Lee el EXIF de JPEG (segmento APP1) y de TIFF/DNG (la cabecera es la del propio archivo),
// solo los trozos que hacen falta.

async function trozo(blob, off, lon) {
  return new DataView(await blob.slice(off, off + lon).arrayBuffer());
}

/** Las entradas de un IFD: Map(tag → {tipo, cuenta, valor (DataView en su sitio)}). */
async function leerIfd(blob, base, off, le) {
  const cab = await trozo(blob, base + off, 2);
  if (cab.byteLength < 2) return null;
  const n = cab.getUint16(0, le);
  if (!n || n > 1000) return null;
  const dv = await trozo(blob, base + off + 2, n * 12);
  if (dv.byteLength < n * 12) return null;
  const tags = new Map();
  for (let i = 0; i < n; i++) {
    const e = i * 12;
    tags.set(dv.getUint16(e, le), { tipo: dv.getUint16(e + 2, le), cuenta: dv.getUint32(e + 4, le), e, dv });
  }
  return tags;
}

const TAM = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 11: 4, 12: 8 };

async function valor(blob, base, entrada, le) {
  if (!entrada) return undefined;
  const { tipo, cuenta, e, dv } = entrada;
  const tam = (TAM[tipo] ?? 0) * cuenta;
  if (!tam || cuenta > 256) return undefined;
  const datos = tam <= 4 ? new DataView(dv.buffer, dv.byteOffset + e + 8, 4) : await trozo(blob, base + dv.getUint32(e + 8, le), tam);
  if (datos.byteLength < tam) return undefined;
  if (tipo === 2) return new TextDecoder('latin1').decode(new Uint8Array(datos.buffer, datos.byteOffset, cuenta)).replace(/\0.*$/s, '').trim();
  if (tipo === 3) return datos.getUint16(0, le);
  if (tipo === 4) return datos.getUint32(0, le);
  if (tipo === 5) { const d = datos.getUint32(4, le); return d ? datos.getUint32(0, le) / d : undefined; }
  if (tipo === 11) return datos.getFloat32(0, le);
  if (tipo === 12) return datos.getFloat64(0, le);
  return undefined;
}

/** Desplazamiento de la cabecera TIFF dentro del archivo (0 en TIFF/DNG), o -1. */
async function inicioTiff(blob) {
  const c = await trozo(blob, 0, 4);
  if (c.byteLength < 4) return -1;
  const m = c.getUint16(0);
  if (m === 0x4949 || m === 0x4d4d) return 0;
  if (m !== 0xffd8) return -1;
  // JPEG: recorrer los segmentos hasta APP1 «Exif»
  let off = 2;
  for (let i = 0; i < 64; i++) {
    const s = await trozo(blob, off, 10);
    if (s.byteLength < 4 || s.getUint8(0) !== 0xff) return -1;
    const marca = s.getUint8(1), lon = s.getUint16(2);
    if (marca === 0xda || marca === 0xd9) return -1;   // empiezan los datos: sin EXIF
    if (marca === 0xe1 && s.byteLength >= 10 && s.getUint32(4) === 0x45786966 && s.getUint16(8) === 0) return off + 10;
    off += 2 + lon;
  }
  return -1;
}

export async function datosCamara(blob) {
  try {
    const base = await inicioTiff(blob);
    if (base < 0) return null;
    const c = await trozo(blob, base, 8);
    const le = c.getUint16(0) === 0x4949;
    if (c.getUint16(2, le) !== 42) return null;
    const ifd0 = await leerIfd(blob, base, c.getUint32(4, le), le);
    if (!ifd0) return null;
    const r = {};
    const marca = await valor(blob, base, ifd0.get(0x10f), le);
    const modelo = await valor(blob, base, ifd0.get(0x110), le);
    if (marca) r.marca = marca;
    if (modelo) r.modelo = modelo;
    const punteroExif = await valor(blob, base, ifd0.get(0x8769), le);
    const exif = punteroExif ? await leerIfd(blob, base, punteroExif, le) : null;
    for (const tags of [exif, ifd0]) {
      if (!tags) continue;
      const f35 = await valor(blob, base, tags.get(0xa405), le);
      const f = await valor(blob, base, tags.get(0x920a), le);
      if (f35 > 0 && r.focal35 === undefined) r.focal35 = f35;
      if (f > 0 && r.focal === undefined) r.focal = Math.round(f * 100) / 100;
    }
    return Object.keys(r).length ? r : null;
  } catch {
    return null;
  }
}
