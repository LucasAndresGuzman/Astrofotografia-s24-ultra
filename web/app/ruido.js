// ruido.js — reducción de ruido con Siril (G5): de los preajustes a comandos y lectura del registro.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarlo en Node. Siril reduce el ruido con NL-Bayes (Lebrun, Buades y Morel):
// mide solo el nivel de ruido del fondo y busca, para cada trocito de la imagen, otros
// parecidos con los que promediarlo. Un solo comando:
//   denoise [-mod=m] [-da3d] [-nocosmetic] [-vst] [-sos=n [-rho=r]] [-indep]
// - mod (0 < m ≤ 1): mezcla con el original, salida = m·limpia + (1 − m)·original. Es lo que
//   distingue los preajustes: Suave 0,5, Media 0,8, Fuerte 1 (sin -mod, el valor por defecto).
// - da3d: una segunda pasada (DA3D) guiada por la primera; conserva más detalle y baja más el
//   ruido, pero tarda entre 5 y 10 veces más. Es la opción «Más detalle».
// - Por defecto Siril hace antes una corrección cosmética (píxeles calientes y fríos sueltos).
// - vst (para tomas sueltas con muy poca luz), sos e indep no se usan: con imágenes apiladas
//   no mejoran y tardan más (ver docs/notas/g5-ruido.md).
// Siril escribe el ruido del fondo que mide antes y después de NL-Bayes, pero antes de mezclar
// con -mod: para comparar, bgnoise.
//   comandosRuido(d)  → líneas de Siril
//   leerRuido(lineas) → {antes, despues, mezcla, cosmetica, da3d} o {error}
//   leerBgnoise(lineas) → [σ por canal] (en unidades de 0 a 1) o null

export class ErrorRuido extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** Los preajustes: cuánto de la imagen limpia se queda. */
export const NIVELES = {
  suave: { mezcla: 0.5 },
  media: { mezcla: 0.8 },
  fuerte: { mezcla: 1 },
};

/** Número para Siril: con punto, sin ceros de más. */
function numero(x) {
  return String(Number(Number(x).toPrecision(6)));
}

/** {nivel, detalle?, mezcla?} completado con los valores por defecto. mezcla manda sobre el nivel. */
export function completar(d) {
  const nivel = d?.nivel ?? 'media';
  if (!NIVELES[nivel]) throw new ErrorRuido('nivel-desconocido', `Reducción de ruido: nivel desconocido ${nivel}`);
  const mezcla = d?.mezcla ?? NIVELES[nivel].mezcla;
  if (!(Number.isFinite(mezcla) && mezcla > 0 && mezcla <= 1)) throw new ErrorRuido('valor-no-valido', 'mezcla: mayor que 0 y como mucho 1');
  return { nivel, mezcla, detalle: Boolean(d?.detalle) };
}

export function comandosRuido(d) {
  const v = completar(d);
  return [['denoise', ...(v.mezcla < 1 ? [`-mod=${numero(v.mezcla)}`] : []), ...(v.detalle ? ['-da3d'] : [])].join(' ')];
}

/** Lo que escribe denoise. */
export function leerRuido(lineas) {
  const texto = lineas.join('\n');
  const fin = /NL-Bayes Denoising (succeeded|failed)/.exec(texto);
  const antes = /auto parametrisation: measured background noise level is ([\d.eE+-]+)/.exec(texto);
  const despues = /NL-Bayes output: measured background noise level is ([\d.eE+-]+)/.exec(texto);
  const resumen = /NL-Bayes denoise \(mod=([\d.]+)([^)]*)\)/.exec(texto);
  if (fin?.[1] !== 'succeeded' || !antes || !despues) {
    const e = /(Error[^\n]*|Not enough memory[^\n]*|NL-Bayes Denoising failed)/.exec(texto);
    return { error: e ? e[1].trim() : 'Siril no terminó la reducción de ruido.' };
  }
  return {
    antes: Number(antes[1]), despues: Number(despues[1]),
    mezcla: resumen ? Number(resumen[1]) : null,
    cosmetica: /Cosmetic correction: enabled/.test(texto),
    da3d: /DA3D final-stage denoising|DA3D enabled/.test(texto),
  };
}

/** Lo que escribe bgnoise: «Background noise value (channel: #0): 380.008 (5.799e-03)». */
export function leerBgnoise(lineas) {
  const v = [...lineas.join('\n').matchAll(/Background noise value \(channel: #(\d)\): [\d.]+ \(([\d.eE+-]+)\)/g)];
  return v.length ? v.sort((a, b) => a[1] - b[1]).map((m) => Number(m[2])) : null;
}
