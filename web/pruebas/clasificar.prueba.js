// clasificar.prueba.js — pruebas del clasificador de tomas (E4).
// SPDX-License-Identifier: GPL-3.0-or-later
// No usa almacén: tools/test-proyectos.mjs las corre en Node y en Chromium junto a las de
// proyectos. ejecutar() → [{nombre, ok, error?}].
import { tipoDeTexto, cabeceraFits, clasificarArchivo, clasificar, archivosSoltados } from '../app/clasificar.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

/** FITS mínimo: cabecera con las tarjetas dadas (y datos de relleno). */
export function fits(nombre, tarjetas = {}, datos = 2880) {
  const t = (c, v) => (c.padEnd(8) + '= ' + v).padEnd(80);
  let h = t('SIMPLE', 'T'.padStart(20)) + t('BITPIX', '16'.padStart(20)) + t('NAXIS', '0'.padStart(20));
  for (const [c, v] of Object.entries(tarjetas)) h += t(c, typeof v === 'string' ? `'${v.padEnd(8)}'` : String(v).padStart(20));
  h = (h + 'END'.padEnd(80)).padEnd(Math.ceil((h.length + 80) / 2880) * 2880);
  return new File([h, new Uint8Array(datos)], nombre);
}
const crudo = (nombre, ruta) => Object.assign(new File([new Uint8Array(64)], nombre), ruta ? { rutaRelativa: ruta } : {});

const casos = {
  'palabras: inglés, español, números pegados y mezclas'() {
    const t = (x) => tipoDeTexto(x);
    igual(['Light Frame', 'LIGHT', 'Object', 'dark_001', 'Dark001', 'DARKS', 'oscuras', 'Oscúras', 'Flat Field',
      'flats', 'planas', 'Bias Frame', 'biases', 'Offset', 'Dark Flat', 'darkflat_01', 'FlatDarks', 'IMG_0001', 'M42', ''].map(t),
    ['lights', 'lights', 'lights', 'darks', 'darks', 'darks', 'darks', 'darks', 'flats',
      'flats', 'flats', 'biases', 'biases', 'biases', 'biases', 'biases', 'biases', null, null, null], 'tipos');
    // "offset"/"zero" son débiles: en nombres de NINA son ajustes de la cámara
    igual(t('M42_Light_gain100_offset30_0001'), 'lights', 'offset no gana a light');
    igual(t('zero_gain_dark_5'), 'darks', 'zero no gana a dark');
    igual(t('offset_0001'), 'biases', 'offset solo, bias');
  },

  async 'cabecera FITS'() {
    const c = await cabeceraFits(fits('x.fits', { IMAGETYP: 'Dark Frame', EXPTIME: 300, OBJECT: "M42 l''Orion" }));
    igual([c.SIMPLE, c.NAXIS, c.IMAGETYP, c.EXPTIME, c.OBJECT], ['T', '0', 'Dark Frame', '300', "M42 l'Orion"], 'tarjetas');
    igual(await cabeceraFits(new File(['no es un FITS'.padEnd(3000)], 'x.fits')), null, 'no FITS');
  },

  async 'la cabecera FITS manda sobre el nombre'() {
    igual(await clasificarArchivo(fits('light_001.fits', { IMAGETYP: 'Flat Field' })),
      { tipo: 'flats', motivo: 'cabecera FITS: IMAGETYP = Flat Field' }, 'IMAGETYP');
    igual((await clasificarArchivo(fits('a.fit', { FRAME: 'Bias' }))).tipo, 'biases', 'FRAME');
    igual((await clasificarArchivo(fits('a.fts', { OBSTYPE: 'OBJECT' }))).tipo, 'lights', 'OBSTYPE');
    // cabecera sin tipo reconocible: cuenta el nombre
    igual(await clasificarArchivo(fits('dark_3.fits', { IMAGETYP: 'Unknown' })),
      { tipo: 'darks', motivo: 'por el nombre' }, 'IMAGETYP desconocido');
  },

  async 'nombre, carpetas y por defecto'() {
    igual(await clasificarArchivo(crudo('bias_0001.dng')), { tipo: 'biases', motivo: 'por el nombre' }, 'nombre');
    igual(await clasificarArchivo(crudo('IMG_1.CR3', 'sesion/Flats/IMG_1.CR3')), { tipo: 'flats', motivo: 'por la carpeta «Flats»' }, 'carpeta');
    // el nombre gana a la carpeta, y la carpeta más cercana a la lejana
    igual((await clasificarArchivo(crudo('dark_1.nef', 'lights/dark_1.nef'))).tipo, 'darks', 'nombre > carpeta');
    igual((await clasificarArchivo(crudo('x.nef', 'darks/oscuras planas/x.nef'))).tipo, 'biases', 'carpeta cercana (dark flats)');
    igual((await clasificarArchivo(crudo('x.nef', 'flats/2026-12-14/x.nef'))).tipo, 'flats', 'sube carpetas');
    igual(await clasificarArchivo(crudo('IMG_0001.CR3')), { tipo: 'lights', motivo: 'sin pistas: luz por defecto' }, 'por defecto');
    // un FITS sin cabecera válida se clasifica por el nombre, sin fallar
    igual((await clasificarArchivo(new File(['basura'], 'flat_1.fits'))).tipo, 'flats', 'FITS roto');
  },

  async 'soltar carpetas: entra en ellas y guarda la ruta'() {
    // entradas falsas con la forma de FileSystemEntry; readEntries devuelve por lotes (aquí de 2)
    const archivoE = (nombre) => ({ isFile: true, isDirectory: false, name: nombre, file: (ok) => ok(new File(['x'], nombre)) });
    const carpetaE = (nombre, hijos) => ({
      isFile: false, isDirectory: true, name: nombre,
      createReader() { let i = 0; return { readEntries: (ok) => { ok(hijos.slice(i, i + 2)); i += 2; } }; },
    });
    const sesion = carpetaE('sesion', [
      carpetaE('Darks', [archivoE('d1.cr2'), archivoE('d2.cr2'), archivoE('d3.cr2')]),
      carpetaE('Lights', [archivoE('IMG_1.cr2')]),
      archivoE('notas.txt'),
    ]);
    const dt = { items: [{ webkitGetAsEntry: () => sesion }, { webkitGetAsEntry: () => archivoE('suelta.fits') }] };
    const f = await archivosSoltados(dt);
    igual(f.map((x) => x.rutaRelativa).sort(),
      ['sesion/Darks/d1.cr2', 'sesion/Darks/d2.cr2', 'sesion/Darks/d3.cr2', 'sesion/Lights/IMG_1.cr2', 'sesion/notas.txt', 'suelta.fits'], 'rutas');
    const r = await clasificar(f.filter((x) => !x.name.endsWith('.txt')));
    igual(r.map((x) => [x.archivo.name, x.tipo]),
      [['d1.cr2', 'darks'], ['d2.cr2', 'darks'], ['d3.cr2', 'darks'], ['IMG_1.cr2', 'lights'], ['suelta.fits', 'lights']], 'clasificadas por carpeta');
    igual(r[0].motivo, 'por la carpeta «Darks»', 'motivo');
    // sin entradas (navegador viejo): los archivos tal cual
    igual((await archivosSoltados({ items: [], files: [new File(['x'], 'a.fit')] })).map((x) => x.name), ['a.fit'], 'sin entradas');
  },

  async 'una tanda: orden natural y progreso'() {
    const vistos = [];
    const r = await clasificar([crudo('l10.dng'), crudo('l2.dng'), fits('b.fits', { IMAGETYP: 'BIAS' })], (h, t) => vistos.push(`${h}/${t}`));
    igual(r.map((x) => [x.archivo.name, x.tipo]), [['b.fits', 'biases'], ['l2.dng', 'lights'], ['l10.dng', 'lights']], 'tanda');
    igual(vistos, ['1/3', '2/3', '3/3'], 'progreso');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, fn] of Object.entries(casos)) {
    try { await fn(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
