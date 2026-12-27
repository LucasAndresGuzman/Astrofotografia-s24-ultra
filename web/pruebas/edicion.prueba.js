// edicion.prueba.js — pruebas de los comandos de edición (E10: estirado; E11: fondo, color y curvas). tools/test-proyectos.mjs
// las corre en Node y en Chromium. Que Siril (wasm en la página y siril-cli) da el mismo
// resultado con estos comandos lo prueba tools/test-edicion-web.sh. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { comandosEstirado, comandosEdicion, estiradoPorDefecto, ajustarGht, numero, describir, aValor, aPosicion,
  ESTIRADOS, ErrorEdicion, PASOS, pasoPorDefecto, comandosFondo, comandosColor, comandosCurvas, puntosCurva, splineCurva,
  resumirEdicion, comandosCalibracion, comandosNitidez, comandosLimpieza, comandosZona, puntosZona } from '../app/edicion.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function falla(e, codigo, f = comandosEstirado) {
  try { f(e); } catch (x) {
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

  'fondo: no quitar, automático y polinomio'() {
    igual(comandosFondo({ metodo: 'no' }), [], 'no quitar');
    igual(comandosFondo({ metodo: 'auto' }), ['subsky -auto -scale=5 -simplified -degree=2'], 'automático por defecto');
    igual(comandosFondo({ metodo: 'auto', escala: 7.5 }), ['subsky -auto -scale=7.5 -simplified -degree=2'], 'automático');
    igual(comandosFondo({ metodo: 'poli' }), ['subsky 1 -samples=20 -tolerance=1'], 'polinomio por defecto');
    igual(comandosFondo({ metodo: 'poli', grado: 3, muestras: 12, tolerancia: 2.5 }), ['subsky 3 -samples=12 -tolerance=2.5'], 'polinomio');
    falla({ metodo: 'auto', escala: 11 }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'poli', grado: 5 }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'poli', grado: 1.5 }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'poli', muestras: 1 }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'rbf' }, 'metodo-desconocido', comandosFondo);
    falla({ metodo: 'auto', grado: 2 }, 'opcion-desconocida', comandosFondo);
  },

  'fondo a mano: los puntos en el comando, y con pocos no hay comando (H3)'() {
    const puntos = [[0.1, 0.2], [0.9, 0.2], [0.5, 0.8765]];
    igual(comandosFondo({ metodo: 'mano', puntos }), ['subsky -rbf -smooth=0.5 -points=0.1,0.2;0.9,0.2;0.5,0.8765'], 'flexible por defecto');
    igual(comandosFondo({ metodo: 'mano', forma: 'plano', puntos }), ['subsky 1 -points=0.1,0.2;0.9,0.2;0.5,0.8765'], 'plano, sin suavidad');
    igual(comandosFondo({ metodo: 'mano', forma: 'curvo', puntos }), [], 'curvo necesita seis');
    igual(comandosFondo({ metodo: 'mano', forma: 'curvo', puntos: [...puntos, ...puntos.map(([x, y]) => [x, y / 2])] })[0].slice(0, 17), 'subsky 2 -points=', 'curvo con seis');
    igual(comandosFondo({ metodo: 'mano' }), [], 'sin puntos, el fondo se deja como está');
    falla({ metodo: 'mano', puntos: [[0, 0], [1, 1], [2, 0]] }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'mano', puntos: 'x' }, 'valor-no-valido', comandosFondo);
    falla({ metodo: 'auto', puntos }, 'opcion-desconocida', comandosFondo);
    const a = pasoPorDefecto('fondo', 'mano'), b = pasoPorDefecto('fondo', 'mano');
    a.puntos.push([0, 0]);
    igual(b.puntos, [], 'cada uno con su lista');
    igual(resumirEdicion({ estirado: { metodo: 'asinh' }, fondo: { metodo: 'mano', puntos } }).largo.split('; ')[0], 'Fondo con 3 puntos a mano · flexible, suavidad 0,5', 'resumen');
    igual(resumirEdicion({ estirado: { metodo: 'asinh' }, fondo: { metodo: 'mano' } }).corto, 'Asinh', 'sin puntos no cuenta');
  },

  'zona pintada: máscara, cambios con -mask y quitarla; sin pintar o en cero, nada (H3b)'() {
    const trazos = [{ r: 0.1, p: '5000,5000,100' }];
    const mascara = 'mask_from_channel -channel=0 -bitdepth=8 -filename=edicion-mascara.fit';
    igual(comandosZona({ metodo: 'si', trazos, brillo: 0.4 }), [mascara, 'curves 0,0 0.25,0.3175 0.5,0.59 0.75,0.8175 1,1 -mask', 'clear_mask'], 'brillo');
    igual(comandosZona({ metodo: 'si', trazos, contraste: 1, saturacion: -0.5, donde: 'fuera' }),
      [`${mascara} -invert`, 'curves 0,0 0.25,0.1375 0.5,0.5 0.75,0.8625 1,1 -mask', 'satu -0.5 0 -mask', 'clear_mask'], 'contraste y saturación, fuera');
    igual(comandosZona({ metodo: 'si', trazos }), [], 'en cero');
    igual(comandosZona({ metodo: 'si', brillo: 1 }), [], 'sin pintar');
    igual(comandosZona({ metodo: 'si', brillo: 1, trazos: [{ ...trazos[0], b: true }] }), [], 'solo goma');
    igual(comandosZona({ metodo: 'no' }), [], 'no');
    for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) {
      const y = puntosZona({ brillo: b, contraste: c }).map((p) => p[1]);
      if (!y.every((v, i) => v >= 0 && v <= 1 && (!i || v >= y[i - 1]))) throw new Error(`la curva baja con brillo ${b} y contraste ${c}: ${y}`);
    }
    falla({ metodo: 'si', brillo: 2 }, 'valor-no-valido', comandosZona);
    falla({ metodo: 'si', donde: 'arriba' }, 'valor-no-valido', comandosZona);
    falla({ metodo: 'si', trazos: 'x' }, 'valor-no-valido', comandosZona);
    const ed = { estirado: { metodo: 'asinh' }, curvas: { metodo: 'si', medios: 0.6 }, zona: { metodo: 'si', trazos, brillo: -0.2, saturacion: 0.3 } };
    igual(comandosEdicion(ed).map((c) => c.split(' ')[0]), ['asinh', 'curves', 'mask_from_channel', 'curves', 'satu', 'clear_mask'], 'al final');
    igual(resumirEdicion(ed).corto, 'Asinh + curvas + zona', 'resumen corto');
    igual(resumirEdicion(ed).largo.split('; ').at(-1), 'Zona pintada · brillo -0,2 · saturación +0,3', 'resumen largo');
  },

  'color: saturación y proteger el fondo; 0 no da comando'() {
    igual(comandosColor({ metodo: 'si' }), [], 'por defecto, nada');
    igual(comandosColor({ metodo: 'si', saturacion: 0.35 }), ['satu 0.35 1'], 'más saturación');
    igual(comandosColor({ metodo: 'si', saturacion: -0.5, umbral: 0 }), ['satu -0.5 0'], 'menos, sin proteger');
    const p = PASOS.color.metodos.si.parametros.saturacion;
    igual(comandosColor({ metodo: 'si', saturacion: aValor(p, 500) }), [], 'deslizador en el centro');
    falla({ metodo: 'si', saturacion: 1.5 }, 'valor-no-valido', comandosColor);
    falla({ metodo: 'si', umbral: -1 }, 'valor-no-valido', comandosColor);
  },

  'curvas: tres puntos, canal y curva neutra'() {
    igual(comandosCurvas({ metodo: 'si' }), [], 'neutra: nada');
    igual(puntosCurva({ metodo: 'si', medios: 0.6 }), [[0, 0], [0.25, 0.25], [0.5, 0.6], [0.75, 0.75], [1, 1]], 'puntos');
    igual(comandosCurvas({ metodo: 'si', sombras: 0.2, medios: 0.6, luces: 0.8 }),
      ['curves 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1'], 'RGB');
    igual(comandosCurvas({ metodo: 'si', medios: 0.55, canal: 'luminancia' }), ['curves -channel=l 0,0 0.25,0.25 0.5,0.55 0.75,0.75 1,1'], 'luminancia');
    igual(comandosCurvas({ metodo: 'si', luces: 0.9, canal: 'saturacion' }), ['curves -channel=s 0,0 0.25,0.25 0.5,0.5 0.75,0.9 1,1'], 'saturación');
    const p = PASOS.curvas.metodos.si.parametros;
    igual(comandosCurvas({ metodo: 'si', sombras: aValor(p.sombras, 250), medios: aValor(p.medios, 500), luces: aValor(p.luces, 750) }), [], 'deslizadores en su sitio');
    falla({ metodo: 'si', medios: 1.2 }, 'valor-no-valido', comandosCurvas);
    falla({ metodo: 'si', canal: 'verde' }, 'valor-no-valido', comandosCurvas);
  },

  'curvas: la interpolación de Siril pasa por los puntos y queda en [0, 1]'() {
    const f = splineCurva(puntosCurva({ metodo: 'si', sombras: 0.2, medios: 0.6, luces: 0.8 }));
    igual([0, 0.25, 0.5, 0.75, 1].map((x) => Number(f(x).toFixed(9))), [0, 0.2, 0.6, 0.8, 1], 'por los puntos');
    const id = splineCurva(puntosCurva({ metodo: 'si' }));
    for (let x = 0; x <= 1; x += 0.05) if (Math.abs(id(x) - x) > 1e-9) throw new Error(`neutra en ${x}: ${id(x)}`);
    const g = splineCurva(puntosCurva({ metodo: 'si', sombras: 1, medios: 0, luces: 1 }));
    for (let x = 0; x <= 1; x += 0.01) if (g(x) < 0 || g(x) > 1) throw new Error(`fuera de [0, 1] en ${x}`);
  },

  'edición E11: orden de los pasos, resumen y lo guardado en E10'() {
    const ed = { fondo: { metodo: 'auto' }, estirado: { metodo: 'ght' }, color: { metodo: 'si', saturacion: 0.3 },
      curvas: { metodo: 'si', medios: 0.6, canal: 'luminancia' } };
    igual(comandosEdicion(ed), ['subsky -auto -scale=5 -simplified -degree=2', 'ght -D=3 -B=5 -SP=0.02 -LP=0 -HP=1 -human', 'satu 0.3 1',
      'curves -channel=l 0,0 0.25,0.25 0.5,0.6 0.75,0.75 1,1'], 'fondo, estirado, color y curvas');
    igual(resumirEdicion(ed).corto, 'GHT + fondo + color + curvas', 'resumen corto');
    igual(resumirEdicion(ed).largo.split('; ').map((x) => x.split(' · ')[0]), ['Fondo automático', 'GHT', 'Saturación +0,3', 'Curvas (luminancia)'], 'resumen largo');
    const neutra = Object.fromEntries(Object.keys(PASOS).map((k) => [k, pasoPorDefecto(k)]));
    igual(comandosEdicion(neutra), ['autostretch -linked -2.8 0.25'], 'por defecto: solo el estirado');
    igual(resumirEdicion(neutra), { corto: 'Automático', largo: 'Automático · recorte de sombras -2,8 · brillo del fondo 0,25' }, 'neutra');
    igual(resumirEdicion({ metodo: 'ght', D: 4 }).corto, 'GHT', 'lo que guardaba E10');
    for (const [k, paso] of Object.entries(PASOS)) {
      for (const [m, def] of Object.entries(paso.metodos)) {
        for (const [q, p] of Object.entries(def.parametros)) {
          const v = aValor(p, aPosicion(p, p.defecto));
          if (Math.abs(v - p.defecto) > p.paso * (p.log ? 2 : 0.5)) throw new Error(`${k}.${m}.${q}: ${p.defecto} → ${v}`);
        }
      }
    }
  },

  'color fotométrico antes de editar (G3b)'() {
    igual(comandosCalibracion(undefined), [], 'sin calibración');
    igual(comandosCalibracion({ metodo: 'no' }), [], 'no');
    igual(comandosCalibracion({ metodo: 'pcc' }), ['pcc'], 'pcc');
    let fallo = null;
    try { comandosCalibracion({ metodo: 'spcc' }); } catch (e) { fallo = e.codigo; }
    igual(fallo, 'metodo-desconocido', 'método desconocido');
    const ed = { calibracion: { metodo: 'pcc', factores: [1, 0.7901, 0.5579] }, fondo: { metodo: 'auto' }, estirado: { metodo: 'asinh' } };
    igual(resumirEdicion(ed).corto, 'PCC + Asinh + fondo', 'resumen corto');
    igual(resumirEdicion(ed).largo.split('; ').map((x) => x.split(' · ').slice(0, 2).join(' · ')),
      ['Color fotométrico (PCC) · R 1,000', 'Fondo automático · suavidad 5', 'Asinh · fuerza 50'], 'resumen largo: PCC primero, con los factores');
    igual(resumirEdicion({ ...ed, calibracion: { metodo: 'pcc' } }).largo.split('; ')[0], 'Color fotométrico (PCC)', 'sin factores');
    igual(resumirEdicion({ ...ed, calibracion: { metodo: 'no' } }).corto, 'Asinh + fondo', 'sin PCC');
  },

  'nitidez: deconvolución en la copia base (G4b)'() {
    igual(PASOS.nitidez.base, true, 'paso de base');
    igual(comandosNitidez(pasoPorDefecto('nitidez')), [], 'por defecto, sin nitidez');
    igual(comandosNitidez(pasoPorDefecto('nitidez', 'rl')), ['makepsf stars -sym', 'rl -mul -iters=10'], 'Richardson-Lucy por defecto');
    igual(comandosNitidez({ metodo: 'rl', iteraciones: 25, suavizar: true }), ['makepsf stars -sym', 'rl -mul -iters=25 -tv -alpha=3000'], 'suavizando el ruido');
    igual(comandosNitidez({ metodo: 'wiener', detalle: 800, psf: 'gauss', fwhm: 4 }), ['makepsf manual -gaussian -fwhm=4', 'wiener -alpha=800'], 'Wiener con gaussiana');
    igual(comandosNitidez({ metodo: 'wiener', psf: 'gauss', fwhm: 4 }, 0.5), ['makepsf manual -gaussian -fwhm=2', 'wiener -alpha=500'], 'en la copia reducida, la FWHM a escala');
    igual(comandosNitidez({ metodo: 'rl' }, 0.5), ['makepsf stars -sym', 'rl -mul -iters=10'], 'la PSF de las estrellas no depende de la escala');
    let fallo = null;
    try { comandosNitidez({ metodo: 'rl', psf: 'gauss', fwhm: 30 }); } catch (e) { fallo = e.codigo; }
    igual(fallo, 'valor-no-valido', 'FWHM fuera de rango');
    const ed = { fondo: { metodo: 'auto' }, nitidez: { metodo: 'rl', iteraciones: 20 }, estirado: { metodo: 'asinh' } };
    igual(comandosEdicion(ed), ['subsky -auto -scale=5 -simplified -degree=2', 'asinh -human 50 0'], 'la nitidez no entra en los comandos de cada vista previa');
    igual(resumirEdicion(ed).corto, 'Asinh + fondo + nitidez', 'resumen corto');
    igual(resumirEdicion(ed).largo.split('; ').map((x) => x.split(' · ').slice(0, 2).join(' · ')),
      ['Fondo automático · suavidad 5', 'Nitidez Richardson-Lucy · 20 iteraciones', 'Asinh · fuerza 50'], 'resumen largo: nitidez antes del estirado');
    igual(resumirEdicion({ ...ed, nitidez: { metodo: 'wiener', psf: 'gauss', fwhm: 2.5 } }).largo.split('; ')[1],
      'Nitidez Wiener · detalle 500 · PSF gaussiana de 2,5 px', 'Wiener con gaussiana');
  },
  'ruido: reducción de ruido en la copia base (G5b)'() {
    igual(PASOS.ruido.base, true, 'paso de base');
    igual(Object.keys(PASOS), ['fondo', 'nitidez', 'ruido', 'estirado', 'color', 'curvas', 'zona'], 'después de la nitidez, antes de estirar');
    igual(comandosLimpieza(pasoPorDefecto('ruido')), [], 'por defecto, sin reducir el ruido');
    igual(['suave', 'media', 'fuerte'].map((m) => comandosLimpieza(pasoPorDefecto('ruido', m))[0]),
      ['denoise -mod=0.5', 'denoise -mod=0.8', 'denoise'], 'los tres preajustes');
    igual(comandosLimpieza({ metodo: 'fuerte', detalle: true }), ['denoise -da3d'], 'más detalle');
    let fallo = null;
    try { comandosLimpieza({ metodo: 'media', mezcla: 0.3 }); } catch (e) { fallo = e.codigo; }
    igual(fallo, 'opcion-desconocida', 'solo los preajustes');
    const ed = { nitidez: { metodo: 'rl' }, ruido: { metodo: 'media', detalle: true }, estirado: { metodo: 'asinh' } };
    igual(comandosEdicion(ed), ['asinh -human 50 0'], 'el ruido no entra en los comandos de cada vista previa');
    igual(resumirEdicion(ed).corto, 'Asinh + nitidez + ruido', 'resumen corto');
    igual(resumirEdicion(ed).largo.split('; ').map((x) => x.split(' · ')[0]),
      ['Nitidez Richardson-Lucy', 'Reducción de ruido media', 'Asinh'], 'resumen largo: nitidez, ruido, estirado');
    igual(resumirEdicion(ed).largo.split('; ')[1], 'Reducción de ruido media · más detalle', 'con más detalle');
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
