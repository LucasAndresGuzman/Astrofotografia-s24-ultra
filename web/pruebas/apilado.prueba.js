// apilado.prueba.js — las opciones de apilado de Procesar (E18a, apilado.js): lo que se elige en
// la pantalla → los comandos de Siril. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { APILADO_DEFECTO, VALORES, NOMBRES_RECHAZO, limpiarApilado, opcionesApilado, resumirApilado } from '../app/apilado.js';
import { generarScript } from '../app/script-siril.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
const script = (cambios, lights = 20) => generarScript({ tomas: { lights }, camara: 'rgb', ...opcionesApilado(limpiarApilado(cambios)) });
const claves = (r) => r.comandos.filter((c) => /^(register|seqapplyreg|stack) /.test(c));
const APILAR = 'stack r_light rej w 3 3 -norm=addscale -output_norm -rgb_equal -32b -out=../resultado';

const casos = {
  'por defecto: el mismo script que antes de haber opciones'() {
    igual(script({}).texto, generarScript({ tomas: { lights: 20 }, camara: 'rgb' }).texto, 'script');
    igual(resumirApilado(APILADO_DEFECTO), '', 'resumen');
  },
  'usar las mejores'() {
    const r = script({ usar: 75 });
    igual([r.luces, claves(r)], [15, ['register light', APILAR.replace(' -32b', ' -filter-wfwhm=75% -32b')]], '75 %');
  },
  'recortar y completo: dos pasadas con encuadre'() {
    igual(claves(script({ bordes: 'recortar' })), ['register light -2pass', 'seqapplyreg light -framing=min', APILAR], 'recortar');
    igual(claves(script({ bordes: 'completo' })), ['register light -2pass', 'seqapplyreg light -framing=max', APILAR], 'completo');
    igual(claves(script({ bordes: 'recortar', usar: 50 }))[1], 'seqapplyreg light -framing=min -filter-wfwhm=50%', 'recortar las mejores');
  },
  'mediana, sola y con las mejores'() {
    const m = 'stack r_light med -norm=addscale -output_norm -rgb_equal -32b -out=../resultado';
    igual(claves(script({ combinar: 'mediana', rechazo: 'gesd' })), ['register light', m], 'mediana (el rechazo no cuenta)');
    igual(claves(script({ combinar: 'mediana', usar: 90 })), ['register light -2pass', 'seqapplyreg light -filter-wfwhm=90%', m], 'mediana de las mejores');
  },
  'trazas: sin alinear, el máximo y sin aviso; lo demás no cuenta'() {
    const r = script({ estrellas: 'trazas', usar: 50, bordes: 'recortar', combinar: 'mediana' });
    igual([claves(r), r.avisos], [['stack light max -32b -out=../resultado'], []], 'trazas');
    // el máximo de fotos JPEG sale en 8 bits: pm lo pasa a 32 (E18c)
    igual(r.comandos.slice(-5), ['cd ..', 'pm "$resultado$"', 'mirrorx -bottomup', 'save resultado', 'close'], 'final');
    igual(script({}).comandos.at(-4), 'load resultado', 'lo normal se carga como siempre');
  },
  'cada combinación da un script válido'() {
    let n = 0;
    for (const estrellas of VALORES.estrellas) for (const usar of VALORES.usar) for (const bordes of VALORES.bordes)
      for (const combinar of VALORES.combinar) for (const rechazo of VALORES.rechazo) { script({ estrellas, usar, bordes, combinar, rechazo }); n++; }
    igual(n, 2 * 4 * 3 * 2 * 9, 'combinaciones');
    igual(VALORES.rechazo.slice(1).filter((v) => !NOMBRES_RECHAZO[v]), [], 'rechazos sin nombre');
  },
  'pocas fotos: lo explica'() {
    let error = null;
    try { script({ usar: 50 }, 2); } catch (e) { error = e.codigo; }
    igual(error, 'pocas-luces', '50 % de 2');
  },
  'lo guardado se limpia'() {
    igual(limpiarApilado(null), APILADO_DEFECTO, 'nada');
    igual(limpiarApilado({ usar: '75', bordes: 'x', rechazo: 'sigma', otra: 1 }), { ...APILADO_DEFECTO, rechazo: 'sigma' }, 'valores raros');
  },
  'el resumen'() {
    igual(resumirApilado({ ...APILADO_DEFECTO, usar: 75, bordes: 'recortar', rechazo: 'sigma' }), 'el 75 % mejor · bordes recortados · rechazo: sigma', 'varias');
    igual(resumirApilado({ ...APILADO_DEFECTO, estrellas: 'trazas', usar: 75 }), 'trazas de estrellas', 'trazas');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
