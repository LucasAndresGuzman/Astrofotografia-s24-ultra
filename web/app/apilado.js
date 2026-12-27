// apilado.js — las opciones de apilado de la pantalla Procesar (E18a), sin DOM: lo que se elige
// con palabras de fotógrafo → las opciones del generador de scripts (script-siril.js).
// SPDX-License-Identifier: GPL-3.0-or-later
//
//   estrellas  'fijas' (alinear y juntar) o 'trazas' (sin alinear, el máximo de cada píxel)
//   usar       % de fotos que se apilan, las de mejor wFWHM (estrellas más finas y más estrellas)
//   bordes     'normal' (el tamaño de una foto), 'recortar' (solo lo que está en todas) o
//              'completo' (todo lo que sale en alguna)
//   combinar   'promedio' (con rechazo) o 'mediana'
//   rechazo    'auto' o una clave de RECHAZOS; solo con el promedio
//
// Se guardan en procesado.json del proyecto. Con trazas solo cuenta «estrellas»; lo demás se
// conserva por si se vuelve a «fijas».
import { RECHAZOS } from './script-siril.js';
import { t as tr } from './idioma.js';

export const APILADO_DEFECTO = Object.freeze({ estrellas: 'fijas', usar: 100, bordes: 'normal', combinar: 'promedio', rechazo: 'auto' });
export const VALORES = {
  estrellas: ['fijas', 'trazas'],
  usar: [100, 90, 75, 50],
  bordes: ['normal', 'recortar', 'completo'],
  combinar: ['promedio', 'mediana'],
  rechazo: ['auto', ...Object.keys(RECHAZOS)],
};

/** Los rechazos como se enseñan en la lista. */
export const NOMBRES_RECHAZO = {
  ninguno: tr('Ninguno'), percentil: tr('Percentil'), sigma: 'Sigma', 'sigma-mediana': tr('Sigma con mediana'),
  winsorizado: tr('Sigma winsorizado'), lineal: tr('Ajuste lineal'), gesd: 'GESD', mad: 'MAD',
};

/** El nombre dentro de una frase: «sigma winsorizado», pero «GESD» y «MAD». */
export function enFrase(rechazo) {
  const n = NOMBRES_RECHAZO[rechazo];
  return n === n.toUpperCase() ? n : n.toLowerCase();
}

/** Lo que venga de procesado.json, limpio: lo que no valga, por defecto. */
export function limpiarApilado(x) {
  const r = { ...APILADO_DEFECTO };
  for (const k of Object.keys(r)) if (VALORES[k].includes(x?.[k])) r[k] = x[k];
  return r;
}

/** Las opciones de generarScript(). */
export function opcionesApilado(o) {
  if (o.estrellas === 'trazas') return { alineado: 'no', metodo: 'max' };
  const mejores = o.usar < 100 ? o.usar : null;
  // el encuadre necesita dos pasadas; elegir las mejores con la mediana, también
  const dosPasadas = o.bordes !== 'normal' || (o.combinar === 'mediana' && mejores !== null);
  return {
    alineado: dosPasadas ? 'dos-pasadas' : 'estrellas',
    encuadre: { normal: 'referencia', recortar: 'min', completo: 'max' }[o.bordes],
    metodo: o.combinar === 'mediana' ? 'mediana' : 'media',
    mejores,
    ...(o.combinar === 'promedio' ? { rechazo: o.rechazo } : {}),
  };
}

/** Lo que se cambió, en pocas palabras; '' si está todo por defecto. */
export function resumirApilado(o) {
  if (o.estrellas === 'trazas') return tr('trazas de estrellas');
  return [
    o.usar < 100 ? tr('el {p} % mejor', { p: o.usar }) : null,
    { recortar: tr('bordes recortados'), completo: tr('campo completo') }[o.bordes] ?? null,
    o.combinar === 'mediana' ? tr('mediana') : o.rechazo !== 'auto' ? tr('rechazo: {nombre}', { nombre: enFrase(o.rechazo) }) : null,
  ].filter(Boolean).join(' · ');
}
