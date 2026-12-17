// edicion.prueba.js — pruebas de los comandos de edición (E10: estirado). tools/test-proyectos.mjs
// las corre en Node y en Chromium. Que Siril (wasm en la página y siril-cli) da el mismo
// resultado con estos comandos lo prueba tools/test-edicion-web.sh. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { comandosEstirado, comandosEdicion, estiradoPorDefecto, ajustarGht, numero, describir, aValor, aPosicion,
  ESTIRADOS, ErrorEdicion } from '../app/edicion.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(e, codigo) {
  try { comandosEstirado(e); } catch (x) {
    if (x instanceof ErrorEdicion && x.codigo === codigo) return;
    throw new Error(`esperaba ${codigo}, salió ${x.codigo ?? x.message}`);
  }
  throw new Error(`esperaba ${codigo} y no falló`);
}

const casos = {
  'automático: por defecto, los valores de Siril y enlazado'() {
    igual(comandosEstirado({ metodo: 'auto' }), ['autostretch -linked -2.8 0.25'], 'por defecto');
    igual(comandosEstirado({ metodo: 'auto', sombras: -1.5, fondo: 0.1, enlazado: false }), ['autostretch -1.5 0.1'], 'sin enlazar');
  },

  'asinh: fuerza, punto negro y luminancia humana'() {
    igual(comandosEstirado({ metodo: 'asinh' }), ['asinh -human 50 0'], 'por defecto');
    igual(comandosEstirado({ metodo: 'asinh', fuerza: 120, negro: 0.004, humano: false }), ['asinh 120 0.004'], 'a mano');
  },

  'GHT: todos los parámetros y el modo de color'() {
    igual(comandosEstirado({ metodo: 'ght' }), ['ght -D=3 -B=5 -SP=0.02 -LP=0 -HP=1 -human'], 'por defecto');
    igual(comandosEstirado({ metodo: 'ght', D: 2.5, B: 0, SP: 0.1, LP: 0.05, HP: 0.8, color: 'independiente' }),
      ['ght -D=2.5 -B=0 -SP=0.1 -LP=0.05 -HP=0.8 -independent'], 'a mano');
    igual(comandosEstirado({ metodo: 'ght', color: 'par' }), ['ght -D=3 -B=5 -SP=0.02 -LP=0 -HP=1 -even'], 'luminancia par');
  },

  'números: con punto y sin ruido de coma flotante'() {
    igual([numero(0.1 + 0.2), numero(-0), numero(1e-7), numero(1000), numero(0.0005)], ['0.3', '0', '1e-7', '1000', '0.0005'], 'formato');
    igual(comandosEstirado({ metodo: 'auto', fondo: 0.07 + 0.01 * 3 }), ['autostretch -linked -2.8 0.1'], 'en el comando');
  },

  'rangos de Siril: lo que Siril rechazaría falla antes'() {
    falla({ metodo: 'auto', fondo: 1.2 }, 'valor-no-valido');
    falla({ metodo: 'asinh', fuerza: 0.5 }, 'valor-no-valido');
    falla({ metodo: 'asinh', negro: 1 }, 'valor-no-valido');
    falla({ metodo: 'ght', D: 0 }, 'valor-no-valido');
    falla({ metodo: 'ght', D: 11 }, 'valor-no-valido');
    falla({ metodo: 'ght', B: -1 }, 'valor-no-valido');
    falla({ metodo: 'ght', SP: 0.1, LP: 0.2 }, 'valor-no-valido');
    falla({ metodo: 'ght', SP: 0.5, HP: 0.4 }, 'valor-no-valido');
    falla({ metodo: 'ght', color: 'raro' }, 'valor-no-valido');
    falla({ metodo: 'auto', fondo: NaN }, 'valor-no-valido');
    falla({ metodo: 'curvas' }, 'metodo-desconocido');
    falla({ metodo: 'asinh', D: 3 }, 'opcion-desconocida');
  },

  'GHT: mover SP, LP o HP mantiene LP ≤ SP ≤ HP'() {
    const e = { ...estiradoPorDefecto('ght'), SP: 0.1, LP: 0.05, HP: 0.5 };
    igual(ajustarGht({ ...e, SP: 0.02 }, 'SP'), { ...e, SP: 0.02, LP: 0.02 }, 'SP baja y arrastra LP');
    igual(ajustarGht({ ...e, SP: 0.7 }, 'SP'), { ...e, SP: 0.7, HP: 0.7 }, 'SP sube y arrastra HP');
    igual(ajustarGht({ ...e, LP: 0.3 }, 'LP'), { ...e, LP: 0.3, SP: 0.3 }, 'LP empuja SP');
    igual(ajustarGht({ ...e, HP: 0.01 }, 'HP'), { ...e, HP: 0.01, SP: 0.01, LP: 0.01 }, 'HP empuja SP y LP');
    for (const x of [ajustarGht({ ...e, SP: 0.9 }, 'SP'), ajustarGht({ ...e, HP: 0 }, 'HP')]) comandosEstirado(x);
  },

  'deslizadores: lineal y logarítmico, ida y vuelta'() {
    const f = ESTIRADOS.asinh.parametros.fuerza;
    igual([aValor(f, 0), aValor(f, 1000), aValor(f, 500)], [1, 1000, 32], 'fuerza logarítmica');
    igual(aPosicion(f, 50), 566, 'posición de 50');
    for (const [m, def] of Object.entries(ESTIRADOS)) {
      for (const [k, p] of Object.entries(def.parametros)) {
        const v = aValor(p, aPosicion(p, p.defecto));
        if (Math.abs(v - p.defecto) > p.paso * (p.log ? 2 : 0.5)) throw new Error(`${m}.${k}: ${p.defecto} → ${v}`);
      }
    }
  },

  'edición completa y resumen'() {
    igual(comandosEdicion({ estirado: { metodo: 'asinh', fuerza: 20, negro: 0.01 } }), ['asinh -human 20 0.01'], 'comandos');
    igual(describir({ ...estiradoPorDefecto('asinh'), negro: 0.01 }), 'Asinh · fuerza 50 · punto negro 0,01', 'resumen');
    try { comandosEdicion({}); throw new Error('no falló'); } catch (x) { if (x.codigo !== 'sin-estirado') throw x; }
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
