// fuera.js — qué fotos no entraron en el apilado y por qué (E18b), sin DOM. Sale de dos archivos
// que Siril deja en process/: la secuencia que se alineó (.seq) y la lista de la conversión.
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Las tomas de una secuencia de Siril: [{ n, usada, wfwhm }].
 *   n      número de la toma: el del archivo que creó convert (light_00003 → 3)
 *   usada  false si Siril no la pudo alinear
 *   wfwhm  tamaño de las estrellas, peor cuantas menos se reconocen; null si no se midió
 * Líneas: «I número incluida …» por toma y, en el mismo orden, «R<capa> fwhm wfwhm …» de la capa
 * con la que se alineó (en color, solo una las tiene).
 */
export function leerSecuencia(texto) {
  const tomas = [], medidas = [];
  for (const l of String(texto).split('\n')) {
    const i = /^I (\d+) ([01])\b/.exec(l);
    if (i) tomas.push({ n: Number(i[1]), usada: i[2] === '1', wfwhm: null });
    const r = /^R\S* (\S+) (\S+)/.exec(l);
    if (r) medidas.push(Number(r[2]));
  }
  if (medidas.length === tomas.length) tomas.forEach((t, k) => { if (medidas[k] > 0) t.wfwhm = medidas[k]; });
  return tomas;
}

/** light_conversion.txt → Map(número → nombre de la foto original). */
export function leerConversion(texto) {
  const nombres = new Map();
  for (const l of String(texto).split('\n')) {
    const m = /^'(.*)' -> '.*_(\d+)\.\w+(?:\.fz)?'\s*$/.exec(l);
    if (m) nombres.set(Number(m[2]), m[1].split('/').pop());
  }
  return nombres;
}

/**
 * { sinAlinear, peores }: los nombres de las que quedaron fuera; las peores, de peor a mejor.
 * apiladas: las que juntó Siril («Integration of N images»); sobran las de mayor wFWHM, que es
 * como las elige -filter-wfwhm. null: no se sabe, no se dice nada de las peores.
 */
export function fotosFuera(secuencia, conversion, apiladas = null) {
  const tomas = leerSecuencia(secuencia), nombres = leerConversion(conversion);
  const nombre = (t) => nombres.get(t.n) ?? `#${t.n}`;
  const alineadas = tomas.filter((t) => t.usada);
  const medidas = alineadas.every((t) => t.wfwhm !== null);
  const sobran = apiladas !== null && medidas ? Math.max(0, alineadas.length - apiladas) : 0;
  return {
    sinAlinear: tomas.filter((t) => !t.usada).map(nombre),
    peores: [...alineadas].sort((a, b) => b.wfwhm - a.wfwhm).slice(0, sobran).map(nombre),
  };
}
