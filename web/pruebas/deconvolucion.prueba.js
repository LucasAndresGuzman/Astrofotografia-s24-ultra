// deconvolucion.prueba.js — pruebas de la deconvolución (G4): comandos y lectura del registro.
// tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import { completar, comandosPsf, comandosDeconvolucion, leerPsf, leerAplicada, leerFwhm } from '../app/deconvolucion.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(fn, codigo, que) {
  try { fn(); } catch (e) { if (e.codigo === codigo) return; throw new Error(`${que}: ${e.codigo ?? e.message}`); }
  throw new Error(`${que}: no falló`);
}

// registros de verdad de siril-cli (iguales en el motor wasm, tools/test-deconvolucion-web.sh)
const PSF_BUENA = `Running command: makepsf
symmetric kernel
PSF Estimation (Stars): processing...
No stars detected. Finding suitable non-saturated stars...
Findstar: processing for channel 1...
Found 80 suitably bright, non-saturated stars.
Execution time: 0.39 ms
Deconvolution PSF generated.
Est. deconv kernel (from stars)
PSF Estimation (Stars) succeeded.
Execution time: 82.44 ms`;
const PSF_SIN_ESTRELLAS = `Running command: makepsf
symmetric kernel
PSF Estimation (Stars): processing...
No stars detected. Finding suitable non-saturated stars...
Findstar: processing for channel 1...
No suitable stars detectable in this image. Aborting...PSF Estimation (Stars) image processing failed.
PSF Estimation (Stars) failed.
Execution time: 24.34 ms`;
const PSF_MANUAL = `Running command: makepsf
Manual PSF generation:
Gaussian PSF
PSF Estimation (Manual): processing...
Deconvolution PSF generated.
Est. deconv kernel (manual)
PSF Estimation (Manual) succeeded.`;
const RL = `Running command: rl
Deconvolution: processing...
fftwf initialized with 4 threads, planning time limit 60.0 seconds
Execution time: 1.04 s
Multiplicative Richardson-Lucy deconvolution: alpha=0.000, iters=10, No regularization
Deconvolution succeeded.
Execution time: 1.06 s`;
const WIENER = `Running command: wiener
Deconvolution: processing...
Wiener deconvolution: alpha=0.002
Deconvolution succeeded.`;

export const casos = {
  'comandos de la PSF y de la deconvolución'() {
    igual(completar({}), { metodo: 'rl', psf: 'estrellas', alpha: 3000, iteraciones: 10, regularizar: false }, 'por defecto');
    igual(comandosPsf({}), ['makepsf stars -sym'], 'PSF de las estrellas');
    igual(comandosPsf({ psf: 'gauss', fwhm: 3.25 }), ['makepsf manual -gaussian -fwhm=3.25'], 'PSF gaussiana');
    igual(comandosDeconvolucion({}), ['rl -mul -iters=10'], 'Richardson-Lucy multiplicativo');
    igual(comandosDeconvolucion({ iteraciones: 30, regularizar: true, alpha: 1500 }), ['rl -mul -iters=30 -tv -alpha=1500'], 'con regularización');
    igual(comandosDeconvolucion({ metodo: 'sb' }), ['sb -iters=1 -alpha=3000'], 'Split Bregman');
    igual(comandosDeconvolucion({ metodo: 'wiener' }), ['wiener -alpha=500'], 'Wiener (el valor por defecto de Siril: 1/500)');
    falla(() => comandosDeconvolucion({ metodo: 'ciega' }), 'metodo-desconocido', 'método desconocido');
    falla(() => comandosPsf({ psf: 'disco' }), 'psf-desconocida', 'PSF desconocida');
    falla(() => comandosDeconvolucion({ iteraciones: 2.5 }), 'valor-no-valido', 'iteraciones no enteras');
    falla(() => comandosDeconvolucion({ metodo: 'wiener', alpha: -1 }), 'valor-no-valido', 'alpha negativo');
    falla(() => comandosPsf({ psf: 'gauss', fwhm: 0 }), 'valor-no-valido', 'FWHM cero');
  },
  'lectura del registro de Siril'() {
    igual(leerPsf(PSF_BUENA.split('\n')), { origen: 'estrellas', estrellas: 80 }, 'PSF de 80 estrellas');
    igual(leerPsf(PSF_MANUAL.split('\n')), { origen: 'manual', estrellas: null }, 'PSF manual');
    igual(leerPsf(PSF_SIN_ESTRELLAS.split('\n')), { error: 'No suitable stars detectable in this image' }, 'sin estrellas');
    igual(leerPsf([]), { error: 'Siril no pudo hacer la PSF.' }, 'nada');
    igual(leerAplicada(RL.split('\n')), { metodo: 'rl', iteraciones: 10, cortada: null }, 'Richardson-Lucy');
    igual(leerAplicada(WIENER.split('\n')), { metodo: 'wiener', iteraciones: null, cortada: null }, 'Wiener');
    igual(leerAplicada([...RL.split('\n'), 'Richardson-Lucy halted early by the stopping criterion after iteration 7']).cortada, 7, 'parada antes');
    igual(leerAplicada(['Running command: rl', 'Deconvolution: processing...']), { error: 'Siril no terminó la deconvolución.' }, 'cancelada');
    igual(leerFwhm(['Found 97 Gaussian profile stars in image, channel #1 (FWHM 3.616289)']), { estrellas: 97, fwhm: 3.616289 }, 'FWHM de findstar');
    igual(leerFwhm(['Findstar: processing for channel 1...']), null, 'findstar sin estrellas');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, caso] of Object.entries(casos)) {
    try {
      await caso();
      r.push({ nombre, ok: true });
    } catch (e) {
      r.push({ nombre, ok: false, error: e.message });
    }
  }
  return r;
}
