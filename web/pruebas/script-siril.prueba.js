// script-siril.prueba.js — pruebas del generador de scripts de Siril (E6): cada caso compara
// el script generado con el esperado, línea a línea. tools/test-proyectos.mjs las corre en
// Node y en Chromium. Que Siril acepta y ejecuta bien estos scripts lo prueba aparte
// tools/test-scripts-siril.sh con siril-cli. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { generarScript, rechazoAuto, ErrorScript } from '../app/script-siril.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a, null, 1), JSON.stringify(b, null, 1)];
  if (x !== y) {
    // primera línea distinta, para que el fallo se lea
    const [la, lb] = [x.split('\n'), y.split('\n')];
    const i = la.findIndex((l, k) => l !== lb[k]);
    throw new Error(`${que}: línea ${i}: ${la[i]?.trim()} ≠ ${lb[i]?.trim()}`);
  }
}
function falla(opciones, codigo) {
  try { generarScript(opciones); } catch (e) {
    if (e instanceof ErrorScript && e.codigo === codigo) return;
    throw new Error(`esperaba ${codigo}, salió ${e.codigo ?? e.message}`);
  }
  throw new Error(`esperaba ${codigo} y no falló`);
}
const pasos = (r) => r.pasos.map((p) => p.id);

// Bloques que se repiten
const BIAS = ['cd biases', 'convert bias -out=../process', 'cd ../process',
  'stack bias rej w 3 3 -nonorm -out=../masters/bias_stacked', 'cd ..'];
const PLANAS = ['cd flats', 'convert flat -out=../process', 'cd ../process',
  'calibrate flat -bias=../masters/bias_stacked', 'stack pp_flat rej w 3 3 -norm=mul -out=../masters/pp_flat_stacked', 'cd ..'];
const OSCURAS = ['cd darks', 'convert dark -out=../process', 'cd ../process',
  'stack dark rej w 3 3 -nonorm -out=../masters/dark_stacked', 'cd ..'];
const LUCES = ['cd lights', 'convert light -out=../process', 'cd ../process'];
const FIN = ['cd ..', 'load resultado', 'mirrorx -bottomup', 'save resultado', 'close'];

const casos = {
  'solo luces de una cámara color (opciones por defecto)'() {
    const r = generarScript({ tomas: { lights: 20 } });
    igual(r.comandos, [
      'cd lights', 'convert light -debayer -out=../process', 'cd ../process',
      'register light',
      'stack r_light rej w 3 3 -norm=addscale -output_norm -rgb_equal -32b -out=../resultado',
      ...FIN], 'comandos');
    igual([pasos(r), r.resultado, r.rechazo, r.avisos], [['luces', 'alinear', 'apilar', 'resultado'], 'resultado.fit', 'winsorizado', []], 'pasos');
  },

  'mono como la página de apilar (W10): carpeta, sin voltear y otro nombre'() {
    const r = generarScript({ tomas: { lights: 20 }, camara: 'mono', carpeta: '/opfs/sesion-1a2b', voltear: false, salida: 'result' });
    // el mismo apilado que W8/W10 («rej 3 3» es winsorizado en Siril), escrito explícito
    igual(r.comandos, ['cd /opfs/sesion-1a2b', ...LUCES, 'register light',
      'stack r_light rej w 3 3 -norm=addscale -output_norm -32b -out=../result', 'cd ..', 'close'], 'comandos');
    igual(r.pasos[0], { id: 'ajustes', titulo: 'Preparar', comandos: ['cd /opfs/sesion-1a2b'] }, 'paso inicial');
  },

  'color completo: igual que OSC_Preprocessing.ssf de Siril'() {
    const r = generarScript({ tomas: { lights: 20, darks: 10, flats: 15, biases: 30 } });
    igual(r.comandos, [...BIAS, ...PLANAS, ...OSCURAS, ...LUCES,
      'calibrate light -dark=../masters/dark_stacked -flat=../masters/pp_flat_stacked -cc=dark -cfa -equalize_cfa -debayer',
      'register pp_light',
      'stack r_pp_light rej w 3 3 -norm=addscale -output_norm -rgb_equal -32b -out=../resultado',
      ...FIN], 'comandos');
    // el archivo .ssf, con comentarios por paso
    igual(r.texto.split('\n').slice(0, 11), [
      '# Script generado por la app de astrofotografía (Siril)',
      '# Tomas: 20 luces, 10 oscuras, 15 planas, 30 bias · cámara color',
      'requires 1.4.0', '', '# Maestro de bias (30)', ...BIAS, ''], 'texto');
    igual(r.texto.split('\n').filter((l) => l.startsWith('# ')).slice(2), ['# Maestro de bias (30)', '# Maestro de planas (15)',
      '# Maestro de oscuras (10)', '# Convertir las luces (20)', '# Calibrar las luces', '# Alinear por estrellas',
      '# Apilar 20 luces', '# Guardar el resultado'], 'títulos');
  },

  'fotos ya en color (JPEG, TIFF): sin debayer pero con los fondos igualados'() {
    const r = generarScript({ tomas: { lights: 10, darks: 4 }, camara: 'rgb' });
    igual([r.comandos[6], r.pasos.find((p) => p.id === 'calibrar').comandos[0], r.pasos.find((p) => p.id === 'apilar').comandos[0]], [
      'convert light -out=../process', 'calibrate light -dark=../masters/dark_stacked -cc=dark',
      'stack r_pp_light rej s 3 3 -norm=addscale -output_norm -rgb_equal -32b -out=../resultado'], 'rgb');
  },

  'mono completo: sin CFA ni debayer'() {
    const r = generarScript({ tomas: { lights: 20, darks: 10, flats: 15, biases: 30 }, camara: 'mono' });
    igual(r.pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -dark=../masters/dark_stacked -flat=../masters/pp_flat_stacked -cc=dark'], 'calibrar');
    igual(r.pasos.find((p) => p.id === 'apilar').comandos,
      ['stack r_pp_light rej w 3 3 -norm=addscale -output_norm -32b -out=../resultado'], 'apilar');
  },

  'sin bias: offset sintético para las planas; las luces, con la oscura'() {
    const r = generarScript({ tomas: { lights: 12, darks: 10, flats: 15 }, offset: 2048 });
    igual(r.pasos.find((p) => p.id === 'planas').comandos[3], 'calibrate flat -bias="=2048"', 'planas');
    igual(r.pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -dark=../masters/dark_stacked -flat=../masters/pp_flat_stacked -cc=dark -cfa -equalize_cfa -debayer'], 'luces');
    igual(pasos(r), ['planas', 'oscuras', 'luces', 'calibrar', 'alinear', 'apilar', 'resultado'], 'pasos');
    // sin oscuras, el offset también va a las luces (para que la plana divida bien)
    igual(generarScript({ tomas: { lights: 12, flats: 15 }, offset: 2048, camara: 'mono' }).pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -bias="=2048" -flat=../masters/pp_flat_stacked'], 'luces sin oscuras');
  },

  'planas sin bias ni offset: se apilan tal cual y se avisa'() {
    const r = generarScript({ tomas: { lights: 12, darks: 10, flats: 15 }, camara: 'mono' });
    igual(r.pasos.find((p) => p.id === 'planas').comandos, ['cd flats', 'convert flat -out=../process', 'cd ../process',
      'stack flat rej w 3 3 -norm=mul -out=../masters/pp_flat_stacked', 'cd ..'], 'planas');
    igual(r.avisos, ['Las planas no tienen bias ni offset con que calibrarse: la corrección del viñeteo será aproximada.'], 'aviso');
  },

  'planas y bias sin oscuras: luces con bias, sin corrección cosmética'() {
    const r = generarScript({ tomas: { lights: 12, flats: 15, biases: 30 } });
    igual(r.pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -bias=../masters/bias_stacked -flat=../masters/pp_flat_stacked -cfa -equalize_cfa -debayer'], 'calibrar');
    // solo oscuras, sin planas: ni -equalize_cfa ni bias
    igual(generarScript({ tomas: { lights: 12, darks: 5 }, cosmetica: false }).pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -dark=../masters/dark_stacked -cfa -debayer'], 'solo oscuras, sin cosmética');
  },

  'maestros de 1 y 2 tomas'() {
    const r = generarScript({ tomas: { lights: 5, darks: 2, flats: 1, biases: 1 } });
    // una toma: es el maestro (y una sola toma convertida no es secuencia: calibrate_single)
    igual(r.pasos.find((p) => p.id === 'bias').comandos, ['cd biases', 'convert bias -out=../process', 'cd ../process', 'cd ..'], 'bias');
    igual(r.pasos.find((p) => p.id === 'planas').comandos, ['cd flats', 'convert flat -out=../process', 'cd ../process',
      'calibrate_single flat_00001 -bias=bias_00001', 'cd ..'], 'planas');
    // dos tomas: media sin rechazo
    igual(r.pasos.find((p) => p.id === 'oscuras').comandos[3], 'stack dark rej n -nonorm -out=../masters/dark_stacked', 'oscuras');
    igual(r.pasos.find((p) => p.id === 'calibrar').comandos,
      ['calibrate light -dark=../masters/dark_stacked -flat=pp_flat_00001 -cc=dark -cfa -equalize_cfa -debayer'], 'calibrar');
    igual(r.avisos, ['Solo hay 1 toma de bias: se usa tal cual, con todo su ruido.',
      'Solo hay 1 toma de planas: se usa tal cual, con todo su ruido.'], 'avisos');
  },

  'rechazo automático según el número de luces y umbrales a mano'() {
    igual([2, 3, 6, 7, 14, 15, 49, 50, 300].map(rechazoAuto),
      ['ninguno', 'percentil', 'percentil', 'sigma', 'sigma', 'winsorizado', 'winsorizado', 'gesd', 'gesd'], 'tabla');
    const apilar = (o) => generarScript({ camara: 'mono', ...o }).pasos.find((p) => p.id === 'apilar').comandos[0];
    igual([apilar({ tomas: { lights: 2 } }), apilar({ tomas: { lights: 5 } }), apilar({ tomas: { lights: 10 } }), apilar({ tomas: { lights: 80 } })], [
      'stack r_light rej n -norm=addscale -output_norm -32b -out=../resultado',
      'stack r_light rej p 0.2 0.1 -norm=addscale -output_norm -32b -out=../resultado',
      'stack r_light rej s 3 3 -norm=addscale -output_norm -32b -out=../resultado',
      'stack r_light rej g 0.3 0.05 -norm=addscale -output_norm -32b -out=../resultado'], 'automático');
    igual(apilar({ tomas: { lights: 30 }, rechazo: 'lineal', umbrales: [4, 2.5], bits32: false }),
      'stack r_light rej l 4 2.5 -norm=addscale -output_norm -out=../resultado', 'a mano');
    igual(apilar({ tomas: { lights: 30 }, rechazo: 'mad' }), 'stack r_light rej a 3 3 -norm=addscale -output_norm -32b -out=../resultado', 'MAD');
  },

  'dos pasadas: encuadre y las mejores por wFWHM al aplicar el alineado'() {
    const r = generarScript({ tomas: { lights: 6, darks: 2, flats: 3 }, offset: 1000, alineado: 'dos-pasadas', encuadre: 'max', mejores: 80, peso: 'wfwhm' });
    igual(r.pasos.find((p) => p.id === 'alinear').comandos, ['register pp_light -2pass', 'seqapplyreg pp_light -framing=max -filter-wfwhm=80%'], 'alinear');
    // Siril se queda con floor(80·5/100)+1 = 5 de 6, y el rechazo se elige para 5
    igual(r.pasos.find((p) => p.id === 'apilar'), { id: 'apilar', titulo: 'Apilar las 5 mejores de 6 luces',
      comandos: ['stack r_pp_light rej p 0.2 0.1 -norm=addscale -output_norm -rgb_equal -weight=wfwhm -32b -out=../resultado'] }, 'apilar');
  },

  'mediana, suma, sin alinear y las mejores al apilar'() {
    const ap = (o) => generarScript({ tomas: { lights: 20 }, camara: 'mono', ...o }).pasos.find((p) => p.id === 'apilar').comandos[0];
    igual(ap({ metodo: 'mediana' }), 'stack r_light med -norm=addscale -output_norm -32b -out=../resultado', 'mediana');
    igual(ap({ metodo: 'suma', bits32: false }), 'stack r_light sum -out=../resultado', 'suma');
    igual(ap({ metodo: 'max', alineado: 'dos-pasadas', mejores: 50 }), 'stack r_light max -32b -out=../resultado', 'máximo con las mejores (ya filtradas)');
    igual(ap({ mejores: 90, peso: 'estrellas' }), 'stack r_light rej w 3 3 -norm=addscale -output_norm -weight=nbstars -filter-wfwhm=90% -32b -out=../resultado', 'mejores al apilar');
    const r = generarScript({ tomas: { lights: 20 }, camara: 'mono', alineado: 'no', peso: 'ruido' });
    igual([pasos(r), r.pasos.find((p) => p.id === 'apilar').comandos[0]], [['luces', 'apilar', 'resultado'],
      'stack light rej w 3 3 -norm=addscale -output_norm -weight=noise -32b -out=../resultado'], 'sin alinear');
    igual(r.avisos.length, 1, 'aviso sin alinear');
  },

  'ajustes del motor: setcpu y setmem antes de todo'() {
    const r = generarScript({ tomas: { lights: 3 }, hilos: 8, memoria: 0.75, carpeta: '/opfs/proyectos/p-x1' });
    igual(r.pasos[0].comandos, ['setcpu 8', 'setmem 0.75', 'cd /opfs/proyectos/p-x1'], 'ajustes');
    igual(r.comandos.slice(3, 6), LUCES.map((l) => l.replace('convert light', 'convert light -debayer')), 'después, las luces');
  },

  'resolución reducida y modo de 16 bits (E13)'() {
    // con calibración: se reduce la secuencia calibrada (ya revelada), antes de alinear
    const r = generarScript({ tomas: { lights: 8, darks: 3 }, escala: 0.5, modoBits: 16, bits32: false, hilos: 2, memoria: 0.6 });
    igual(r.pasos[0].comandos, ['setcpu 2', 'setmem 0.6', 'set16bits'], 'preparar');
    igual(pasos(r), ['ajustes', 'oscuras', 'luces', 'calibrar', 'reducir', 'alinear', 'apilar', 'resultado'], 'pasos');
    igual(r.pasos.find((p) => p.id === 'reducir').comandos, ['seqresample pp_light -scale=0.5 -interp=area -prefix=res_'], 'reducir');
    igual(r.pasos.find((p) => p.id === 'alinear').comandos, ['register res_pp_light'], 'alinear lo reducido');
    igual(r.pasos.find((p) => p.id === 'apilar').comandos[0],
      'stack r_res_pp_light rej s 3 3 -norm=addscale -output_norm -rgb_equal -out=../resultado', 'apilar sin -32b');
    // sin calibrar ni alinear, a un cuarto, y 32 bits explícitos
    const s = generarScript({ tomas: { lights: 4 }, camara: 'mono', alineado: 'no', escala: 0.25, modoBits: 32 });
    igual(s.pasos[0].comandos, ['set32bits'], 'preparar 32');
    igual(s.pasos.find((p) => p.id === 'reducir').comandos, ['seqresample light -scale=0.25 -interp=area -prefix=res_'], 'reducir luces');
    igual(s.pasos.find((p) => p.id === 'reducir').titulo, 'Reducir a un cuarto de resolución', 'título');
    igual(s.pasos.find((p) => p.id === 'apilar').comandos[0].split(' ').slice(0, 2), ['stack', 'res_light'], 'apila lo reducido');
    // por defecto, nada de esto
    const d = generarScript({ tomas: { lights: 4 } });
    igual([pasos(d).includes('reducir'), d.comandos.some((c) => /^set(16|32)bits/.test(c))], [false, false], 'por defecto');
  },

  'errores: pocas luces, valores no válidos y combinaciones imposibles'() {
    falla({ tomas: { lights: 1, darks: 10 } }, 'pocas-luces');
    falla({ tomas: { lights: 3 }, mejores: 10 }, 'pocas-luces');
    falla({ tomas: { lights: 9 }, apilado: 'media' }, 'opcion-desconocida');
    falla({ tomas: { lights: 9, otros: 2 } }, 'opcion-desconocida');
    falla({ tomas: { lights: 9.5 } }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, carpeta: '/opfs/mi proyecto' }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, salida: '../fuera' }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, offset: 70000 }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, rechazo: 'gesd', umbrales: [3, 3] }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, memoria: 2 }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, escala: 0.3 }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, modoBits: 8 }, 'valor-no-valido');
    falla({ tomas: { lights: 9 }, encuadre: 'max' }, 'incompatible');
    falla({ tomas: { lights: 9 }, metodo: 'mediana', peso: 'ruido' }, 'incompatible');
    falla({ tomas: { lights: 9 }, metodo: 'suma', mejores: 80 }, 'incompatible');
    falla({ tomas: { lights: 9 }, alineado: 'no', mejores: 80 }, 'incompatible');
    falla({ tomas: { lights: 2 }, rechazo: 'gesd' }, 'incompatible');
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
