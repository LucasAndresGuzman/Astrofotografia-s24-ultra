// color.js — color fotométrico con Siril (G3): los comandos y la lectura del resultado.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// La corrección fotométrica de color (pcc) de Siril mide en la foto, ya resuelta (G2), el color
// de cientos de estrellas y lo compara con el que deberían tener por su índice B−V del catálogo
// (cuerpo negro en sRGB lineal). Saca un factor por canal y lo aplica, y deja neutro el fondo.
// Funciona sin conexión con los catálogos locales de G1 (Tycho-2 trae las magnitudes B y V).
//   leerPcc(lineas) → {factores: [R, G, B], fondo: [R, G, B], estrellas, aviso} o {error}
//     factores: los que aplica Siril (el mayor, 1); aviso: 'pocas' (menos de 20 estrellas) o null

const numero = (x) => Number(x);

export function leerPcc(lineas) {
  const texto = lineas.join('\n');
  const error = /(Error: [^\n]*|No valid stars found\.|Catalog error, no stars identified!|No valid catalog found\.|This command only works on plate solved images|Photometric color correction will do nothing for monochrome images|Cannot run the standalone photometric color calibration[^\n]*|command is not for monochrome images|PCC failed[^\n]*)/.exec(texto);
  const tras = texto.split('After renormalization, the following coefficients are applied')[1];
  if (!tras) return { error: error ? error[1].trim() : 'Siril no dio los factores de color.' };
  const k = [0, 1, 2].map((c) => new RegExp(`K${c}: *([-+0-9.eE]+)`).exec(tras));
  const b = [0, 1, 2].map((c) => new RegExp(`B${c}: *([-+0-9.eE]+)`).exec(tras));
  if (k.some((m) => !m)) return { error: 'Siril no dio los factores de color.' };
  const n = /color calibration using (\d+) stars?/.exec(texto);
  return {
    factores: k.map((m) => numero(m[1])),
    fondo: b.map((m) => (m ? numero(m[1]) : 0)),
    estrellas: n ? Number(n[1]) : null,
    aviso: n && Number(n[1]) < 20 ? 'pocas' : null,
  };
}
