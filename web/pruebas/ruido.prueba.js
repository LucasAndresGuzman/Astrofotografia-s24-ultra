// ruido.prueba.js — pruebas de la reducción de ruido (G5): comandos y lectura del registro.
// tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import { completar, comandosRuido, leerRuido, leerBgnoise } from '../app/ruido.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(fn, codigo, que) {
  try { fn(); } catch (e) { if (e.codigo === codigo) return; throw new Error(`${que}: ${e.codigo ?? e.message}`); }
  throw new Error(`${que}: no falló`);
}

// registros de verdad de siril-cli (iguales en el motor wasm, tools/test-ruido-web.sh)
const BUENO = `Running command: denoise
NL-Bayes Denoising: processing...
Cosmetic correction: enabled, Suppress artefacts: disabled
NL-Bayes auto parametrisation: measured background noise level is 5.778e-03
NL-Bayes output: measured background noise level is 8.817e-04
NL-Bayes denoise (mod=0.500, CC enabled)
NL-Bayes Denoising succeeded.
Execution time: 1.12 s`;
const DA3D = `Running command: denoise
Will carry out final stage DA3D denoising.
NL-Bayes Denoising: processing...
Carrying out final stage DA3D denoising.
Cosmetic correction: enabled, Suppress artefacts: disabled
NL-Bayes auto parametrisation: measured background noise level is 5.778e-03

DA3D final-stage denoising...
NL-Bayes output: measured background noise level is 5.205e-04
NL-Bayes denoise (mod=0.800, DA3D enabled, CC enabled)
NL-Bayes Denoising succeeded.
Execution time: 4.52 s`;
const MAL = `Running command: denoise
Error: modulation must be > 0.0 and <= 1.0.
Error in line 4 ('denoise'): invalid arguments.`;
const BGNOISE = `Background noise: processing...
Noise standard deviation: calculating...
Background noise value (channel: #0): 380.008 (5.799e-03)
Background noise value (channel: #1): 378.080 (5.769e-03)
Background noise value (channel: #2): 377.833 (5.765e-03)
Background noise estimation
Background noise succeeded.`;

export const casos = {
  'comandos de los preajustes': () => {
    igual(completar(), { nivel: 'media', mezcla: 0.8, detalle: false }, 'por defecto');
    igual(comandosRuido({ nivel: 'suave' }), ['denoise -mod=0.5'], 'suave');
    igual(comandosRuido({ nivel: 'media' }), ['denoise -mod=0.8'], 'media');
    igual(comandosRuido({ nivel: 'fuerte' }), ['denoise'], 'fuerte: sin -mod');
    igual(comandosRuido({ nivel: 'fuerte', detalle: true }), ['denoise -da3d'], 'más detalle');
    igual(comandosRuido({ nivel: 'suave', mezcla: 0.35, detalle: true }), ['denoise -mod=0.35 -da3d'], 'mezcla a mano');
    falla(() => comandosRuido({ nivel: 'brutal' }), 'nivel-desconocido', 'nivel');
    falla(() => comandosRuido({ mezcla: 0 }), 'valor-no-valido', 'mezcla 0');
    falla(() => comandosRuido({ mezcla: 1.2 }), 'valor-no-valido', 'mezcla > 1');
  },
  'lectura del registro de Siril': () => {
    igual(leerRuido(BUENO.split('\n')), { antes: 5.778e-3, despues: 8.817e-4, mezcla: 0.5, cosmetica: true, da3d: false }, 'bueno');
    igual(leerRuido(DA3D.split('\n')), { antes: 5.778e-3, despues: 5.205e-4, mezcla: 0.8, cosmetica: true, da3d: true }, 'DA3D');
    igual(leerRuido(MAL.split('\n')), { error: 'Error: modulation must be > 0.0 and <= 1.0.' }, 'error');
    igual(leerRuido(['NL-Bayes Denoising: processing...', 'NL-Bayes Denoising failed.']), { error: 'NL-Bayes Denoising failed' }, 'cancelado');
    igual(leerRuido([]), { error: 'Siril no terminó la reducción de ruido.' }, 'vacío');
    igual(leerBgnoise(BGNOISE.split('\n')), [5.799e-3, 5.769e-3, 5.765e-3], 'bgnoise');
    igual(leerBgnoise(['Background noise value (channel: #0): 12.0 (1.831e-04)']), [1.831e-4], 'bgnoise mono');
    igual(leerBgnoise(['nada']), null, 'sin bgnoise');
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
