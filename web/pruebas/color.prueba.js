// color.prueba.js — pruebas del color fotométrico (G3): lectura del registro de pcc.
// tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import { leerPcc } from '../app/color.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

/** Registro de verdad del motor wasm (tools/test-color-web.sh), igual que el de siril-cli. */
const BUENO = `Running command: pcc
PCC: processing...
Getting stars from local catalogue Tycho-2+NOMAD for PCC, with a radius of 22.42 degrees and limit magnitude 9.90
Computing background reference with tolerance +2.00σ / -2.80σ.
Applying aperture photometry to 3610 stars.
1982 stars excluded from the calculation
Found a solution for color calibration using 1628 stars. Factors:
K0: 1.000	(deviation: 1.966)
K1: 0.790	(deviation: 1.543)
K2: 0.558	(deviation: 1.157)
The photometric color calibration seems to have found an imprecise solution, consider correcting the image gradient first
After renormalization, the following coefficients are applied
White balance factors:
K0: 1.000
K1: 0.790
K2: 0.558
Background reference:
B0: +2.33785e-02
B1: +2.42786e-02
B2: +2.49625e-02
Photometric Color Calibration
PCC succeeded.`.split('\n');

export async function ejecutar() {
  const casos = [
    ['factores, fondo y estrellas', () => {
      igual(leerPcc(BUENO), { factores: [1, 0.79, 0.558], fondo: [0.0233785, 0.0242786, 0.0249625], estrellas: 1628, aviso: null }, 'pcc');
      const pocas = BUENO.map((l) => l.replace('using 1628 stars', 'using 12 stars'));
      igual(leerPcc(pocas).aviso, 'pocas', 'pocas estrellas');
    }],
    ['fallos de Siril', () => {
      igual(leerPcc(['This command only works on plate solved images',
        "Error in line 6 ('pcc'): command is only for plate solved images."]),
      { error: 'This command only works on plate solved images' }, 'sin astrometría');
      igual(leerPcc(["Error in line 6 ('pcc'): command is not for monochrome images."]),
        { error: 'command is not for monochrome images' }, 'monocroma');
      igual(leerPcc(['Applying aperture photometry to 3 stars.', 'No valid stars found.']), { error: 'No valid stars found.' }, 'sin estrellas');
      igual(leerPcc(['PCC: processing...']), { error: 'Siril no dio los factores de color.' }, 'sin factores');
    }],
  ];
  const r = [];
  for (const [nombre, f] of casos) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
