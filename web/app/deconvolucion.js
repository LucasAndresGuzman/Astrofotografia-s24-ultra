// deconvolucion.js — deconvolución con Siril (G4): de las opciones a comandos y lectura del registro.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarlo en Node. La deconvolución deshace en parte el desenfoque (seeing,
// enfoque, temblor): Siril necesita la forma de una estrella, la PSF, y luego la quita de la
// imagen. Se hace sobre la imagen lineal, antes de estirar. Dos pasos, cada uno su comando:
//   1. la PSF:   makepsf stars -sym              medida en las estrellas de la foto (lo normal)
//                makepsf manual -gaussian -fwhm=F  una gaussiana del ancho que se diga, en px
//   2. aplicar:  rl -mul -iters=N [-tv -alpha=A]  Richardson-Lucy multiplicativo (el de
//                                                 descenso de gradiente, el de Siril por defecto,
//                                                 apenas cambia la imagen en pocas iteraciones)
//                sb -iters=N -alpha=A              Split Bregman (regularización de variación total)
//                wiener -alpha=A                   Wiener (un solo paso, el más rápido)
// Rangos de Siril (parse_deconvolve, command.c): alpha en [0, 1e5] (cuanto más bajo, más
// regularización; Siril guarda 1/alpha), iters en [1, 1e5]. La PSF queda en el motor entre
// comandos: hay que hacerla siempre justo antes, y comprobar que salió, porque si makepsf no
// encuentra estrellas el script sigue y rl haría una estimación a ciegas.
//   comandosPsf(d), comandosDeconvolucion(d)  → líneas de Siril
//   leerPsf(lineas)    → {origen: 'estrellas'|'manual', estrellas} o {error}
//   leerAplicada(lineas) → {metodo, iteraciones, cortada} o {error}
//   leerFwhm(lineas)   → {estrellas, fwhm} de findstar, o null

export class ErrorDeconvolucion extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

export const METODOS = {
  rl: { nombre: 'Richardson-Lucy', iteraciones: { min: 1, max: 100, defecto: 10 }, alpha: { min: 10, max: 100000, defecto: 3000 } },
  sb: { nombre: 'Split Bregman', iteraciones: { min: 1, max: 20, defecto: 1 }, alpha: { min: 10, max: 100000, defecto: 3000 } },
  wiener: { nombre: 'Wiener', alpha: { min: 10, max: 100000, defecto: 500 } },
};
export const PSFS = {
  estrellas: { fwhm: null },
  gauss: { fwhm: { min: 1, max: 15, defecto: 3 } },
};

/** Número para Siril: con punto, sin ceros de más. */
function numero(x) {
  const r = Number(Number(x).toPrecision(6));
  return Object.is(r, -0) ? '0' : String(r);
}

function comprobar(cond, campo, texto) {
  if (!cond) throw new ErrorDeconvolucion('valor-no-valido', `${campo}: ${texto}`);
}

/** {metodo, psf, fwhm?, iteraciones?, alpha?, regularizar?} completado con los valores por defecto. */
export function completar(d) {
  const metodo = d?.metodo ?? 'rl';
  const m = METODOS[metodo];
  if (!m) throw new ErrorDeconvolucion('metodo-desconocido', `Deconvolución: método desconocido ${metodo}`);
  const psf = d?.psf ?? 'estrellas';
  if (!PSFS[psf]) throw new ErrorDeconvolucion('psf-desconocida', `Deconvolución: PSF desconocida ${psf}`);
  const v = { metodo, psf, alpha: m.alpha.defecto, ...(m.iteraciones ? { iteraciones: m.iteraciones.defecto } : {}),
    ...(psf === 'gauss' ? { fwhm: PSFS.gauss.fwhm.defecto } : {}), ...(metodo === 'rl' ? { regularizar: false } : {}) };
  for (const [k, x] of Object.entries(d ?? {})) if (x !== undefined && k in v) v[k] = x;
  return v;
}

export function comandosPsf(d) {
  const v = completar(d);
  if (v.psf === 'estrellas') return ['makepsf stars -sym'];
  comprobar(Number.isFinite(v.fwhm) && v.fwhm > 0 && v.fwhm <= PSFS.gauss.fwhm.max, 'fwhm', `entre 0 y ${PSFS.gauss.fwhm.max} px`);
  return [`makepsf manual -gaussian -fwhm=${numero(v.fwhm)}`];
}

export function comandosDeconvolucion(d) {
  const v = completar(d);
  const m = METODOS[v.metodo];
  comprobar(Number.isFinite(v.alpha) && v.alpha >= 0 && v.alpha <= 100000, 'alpha', 'entre 0 y 100000');
  if (m.iteraciones) comprobar(Number.isInteger(v.iteraciones) && v.iteraciones >= 1 && v.iteraciones <= 100000, 'iteraciones', 'entero entre 1 y 100000');
  if (v.metodo === 'rl') return [['rl -mul', `-iters=${v.iteraciones}`, ...(v.regularizar ? ['-tv', `-alpha=${numero(v.alpha)}`] : [])].join(' ')];
  if (v.metodo === 'sb') return [`sb -iters=${v.iteraciones} -alpha=${numero(v.alpha)}`];
  return [`wiener -alpha=${numero(v.alpha)}`];
}

/** Lo que escribe makepsf. */
export function leerPsf(lineas) {
  const texto = lineas.join('\n');
  if (/No suitable stars detectable|PSF Estimation \(\w+\) (image processing )?failed|Error[^\n]*/.test(texto)) {
    const e = /(No suitable stars detectable in this image|PSF Estimation \(\w+\) failed|Error[^\n]*)/.exec(texto);
    return { error: e ? e[1].trim() : 'Siril no pudo hacer la PSF.' };
  }
  const ok = /PSF Estimation \((Stars|Manual)\) succeeded/.exec(texto);
  if (!ok) return { error: 'Siril no pudo hacer la PSF.' };
  const n = /Found (\d+) suitably bright, non-saturated stars/.exec(texto);
  return { origen: ok[1] === 'Stars' ? 'estrellas' : 'manual', estrellas: n ? Number(n[1]) : null };
}

/** Lo que escribe rl, sb o wiener. cortada: Richardson-Lucy paró antes por el criterio de parada. */
export function leerAplicada(lineas) {
  const texto = lineas.join('\n');
  const m = /(Multiplicative Richardson-Lucy|Gradient descent Richardson-Lucy|Split Bregman|Wiener) deconvolution:([^\n]*)/.exec(texto);
  if (!/Deconvolution succeeded/.test(texto) || !m) {
    const e = /(Error[^\n]*|Not enough memory[^\n]*|Deconvolution failed[^\n]*)/.exec(texto);
    return { error: e ? e[1].trim() : 'Siril no terminó la deconvolución.' };
  }
  const metodo = { Wiener: 'wiener', 'Split Bregman': 'sb' }[m[1]] ?? 'rl';
  const cortada = /halted early by the stopping criterion after iteration (\d+)/.exec(texto);
  const iters = /iters=(\d+)/.exec(m[2]);
  return { metodo, iteraciones: iters ? Number(iters[1]) : null, cortada: cortada ? Number(cortada[1]) : null };
}

/** FWHM media de findstar (canal 1): «Found 97 Gaussian profile stars … (FWHM 3.616289)». */
export function leerFwhm(lineas) {
  const m = /Found (\d+) Gaussian profile stars[^\n]*\(FWHM ([\d.]+)\)/.exec(lineas.join('\n'));
  return m ? { estrellas: Number(m[1]), fwhm: Number(m[2]) } : null;
}
