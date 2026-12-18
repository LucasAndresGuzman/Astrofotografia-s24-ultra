// exportar.js — de las opciones de exportación a comandos de Siril (E12). Sin DOM.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Exporta la imagen editada (editado.fit, E10/E11) o el resultado lineal (resultado.fit) de un
// proyecto en JPG, PNG, TIFF o FITS, con los comandos de guardar de Siril:
//   savejpg nombre calidad      8 bits, calidad 1…100
//   savepng nombre              16 bits (8 si la imagen es de 8 bits)
//   savetif[8|32] nombre [-deflate]   8, 16 (savetif) o 32 bits en coma flotante
//   save nombre                 FITS de 32 bits en coma flotante, con la cabecera
// El archivo se escribe como exportar.<ext> en la carpeta del proyecto (lo lee de ahí la página
// para descargarlo o compartirlo sin copiarlo en memoria).
//   - Lineal en JPG, PNG o TIFF: se estira con el automático (autostretch -linked), como el
//     visor; si no, sale casi negro. En FITS va tal cual, para seguir procesando fuera.
//   - Tamaño: original o reducido (resample -maxdim) solo si la imagen es más grande.

import { t } from './idioma.js';

export class ErrorExportar extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

export const FORMATOS = {
  jpg: { nombre: 'JPG', ext: 'jpg', mime: 'image/jpeg', texto: t('Para compartir y verla en cualquier sitio. 8 bits, con pérdida.') },
  png: { nombre: 'PNG', ext: 'png', mime: 'image/png', texto: t('16 bits sin pérdida, para seguir retocando.') },
  tif: { nombre: 'TIFF', ext: 'tif', mime: 'image/tiff', texto: t('Para Photoshop, GIMP o PixInsight: 8, 16 o 32 bits.') },
  fit: { nombre: 'FITS', ext: 'fit', mime: 'application/fits', texto: t('El formato de la astronomía (Siril, PixInsight): 32 bits en coma flotante, con la cabecera.') },
};

/** Tamaños: lado mayor en píxeles (null: el original). */
export const TAMANOS = { original: null, 4096: 4096, 2048: 2048 };
export const BITS_TIFF = [8, 16, 32];
export const CALIDAD = { min: 60, max: 100, paso: 1, defecto: 95 };

export function exportacionPorDefecto() {
  return { formato: 'jpg', origen: 'editado', tamano: 'original', calidad: CALIDAD.defecto, bits: 16, comprimir: true };
}

/** Lo que se exporta de verdad con estas opciones: sin editado.fit, el lineal. */
export function origenReal(o, hayEditado) {
  return o.origen === 'editado' && hayEditado ? 'editado' : 'lineal';
}

/** ¿Se estira antes de guardar? Solo el lineal, y no en FITS. */
export function seEstira(o, hayEditado) {
  return origenReal(o, hayEditado) === 'lineal' && o.formato !== 'fit';
}

/** Tamaño de salida [w, h] (como Siril: el lado mayor a maxdim, el otro redondeado). */
export function tamanoSalida(o, dim) {
  const max = TAMANOS[o.tamano];
  if (!dim || !max || Math.max(...dim) <= max) return dim ? [...dim] : null;
  const f = max / Math.max(...dim);
  return dim.map((x) => Math.max(1, Math.floor(x * f + 0.5)));
}

/**
 * Comandos de Siril para exportar, sin cd ni close.
 * @param o opciones ({formato, origen, tamano, calidad, bits, comprimir})
 * @param hayEditado si el proyecto tiene editado.fit
 * @param dim [ancho, alto] de la imagen de origen (para no ampliar al reducir), o null
 */
export function comandosExportar(o, hayEditado, dim) {
  const f = FORMATOS[o.formato];
  if (!f) throw new ErrorExportar('formato-desconocido', `Formato desconocido: ${o.formato}`);
  if (!(o.tamano in TAMANOS)) throw new ErrorExportar('valor-no-valido', `Tamaño desconocido: ${o.tamano}`);
  if (!['editado', 'lineal'].includes(o.origen)) throw new ErrorExportar('valor-no-valido', `Origen desconocido: ${o.origen}`);
  const c = [`load ${origenReal(o, hayEditado) === 'editado' ? 'editado' : 'resultado'}`];
  if (seEstira(o, hayEditado)) c.push('autostretch -linked');
  const max = TAMANOS[o.tamano];
  if (max && (!dim || Math.max(...dim) > max)) c.push(`resample -maxdim=${max}`);
  if (o.formato === 'jpg') {
    if (!(Number.isInteger(o.calidad) && o.calidad >= 1 && o.calidad <= 100))
      throw new ErrorExportar('valor-no-valido', `Calidad entre 1 y 100: ${o.calidad}`);
    c.push(`savejpg exportar ${o.calidad}`);
  } else if (o.formato === 'png') c.push('savepng exportar');
  else if (o.formato === 'tif') {
    if (!BITS_TIFF.includes(o.bits)) throw new ErrorExportar('valor-no-valido', `TIFF de 8, 16 o 32 bits: ${o.bits}`);
    c.push(`savetif${o.bits === 16 ? '' : o.bits} exportar${o.comprimir ? ' -deflate' : ''}`);
  } else c.push('save exportar');
  return c;
}

/** Nombre del archivo sin la extensión: «Pléyades», «Pléyades lineal 2048 px» (la vista lo pasa
 *  por nombreDescarga, que quita acentos y caracteres raros, y le pone la extensión). */
export function nombreExportado(nombre, o, hayEditado, dim) {
  const partes = [nombre || 'resultado'];
  if (origenReal(o, hayEditado) === 'lineal' && hayEditado) partes.push('lineal');
  const t = tamanoSalida(o, dim);
  if (TAMANOS[o.tamano] && (!dim || (t && t[0] !== dim[0]))) partes.push(`${TAMANOS[o.tamano]} px`);
  return partes.join(' ');
}

/** «1,2 MB», «850 kB». */
export function tamanoArchivo(bytes) {
  if (bytes < 1e6) return `${Math.max(1, Math.round(bytes / 1e3))} kB`;
  return `${(bytes / 1e6).toFixed(bytes < 1e8 ? 1 : 0).replace('.', ',')} MB`;
}
