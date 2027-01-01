// script-siril.js — generador de scripts de Siril (E6): de las tomas de un proyecto y las
// opciones elegidas, la secuencia de comandos de preprocesado y apilado.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sigue la estructura de los scripts oficiales de Siril (siril/scripts/OSC_Preprocessing.ssf
// y Mono_Preprocessing.ssf), pero solo con los pasos que las tomas permiten:
//
//   bias     → masters/bias_stacked     (apilado sin normalizar)
//   planas   → masters/pp_flat_stacked  (calibradas con el bias o un offset; normalización ×)
//   oscuras  → masters/dark_stacked     (apilado sin normalizar; llevan el bias dentro)
//   luces    → convertir, calibrar con lo que haya, (reducir), alinear y apilar con rechazo
//   resultado → <salida>.fit en la carpeta del proyecto
//
// Se trabaja en la carpeta del proyecto (lights/, darks/, flats/, biases/ como en E2), con los
// intermedios en process/ y los maestros en masters/. Un maestro de una sola toma es esa toma.
//
// El resultado sirve para ejecutarlo paso a paso con el motor (pasos[].comandos, E8) o como
// un archivo .ssf (texto) para siril-cli.

export class ErrorScript extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.name = 'ErrorScript';
    this.codigo = codigo;
  }
}

// Rechazo de píxeles: letra de Siril y umbrales por defecto (los del comando stack y las
// preferencias de Siril: sigma 3/3, ajuste lineal 5/5, percentil 0,2/0,1, GESD 0,3/0,05).
import { t as tr } from './idioma.js';

export const RECHAZOS = {
  ninguno: { letra: 'n', umbrales: null, nombre: 'sin rechazo' },
  percentil: { letra: 'p', umbrales: [0.2, 0.1], max: 1, nombre: 'percentil' },
  sigma: { letra: 's', umbrales: [3, 3], max: 10, nombre: 'sigma' },
  'sigma-mediana': { letra: 'm', umbrales: [3, 3], max: 10, nombre: 'sigma con mediana' },
  winsorizado: { letra: 'w', umbrales: [3, 3], max: 10, nombre: 'sigma winsorizado' },
  lineal: { letra: 'l', umbrales: [5, 5], max: 10, nombre: 'ajuste lineal' },
  gesd: { letra: 'g', umbrales: [0.3, 0.05], max: 1, nombre: 'GESD' },
  mad: { letra: 'a', umbrales: [3, 3], max: 10, nombre: 'MAD' },
};

const METODOS = { media: 'rej', mediana: 'med', suma: 'sum', max: 'max', min: 'min' };
const PESOS = { ruido: 'noise', wfwhm: 'wfwhm', estrellas: 'nbstars' };
const ENCUADRES = { referencia: null, max: 'max', min: 'min', cog: 'cog' };
const ALINEADOS = ['estrellas', 'dos-pasadas', 'no'];

export const OPCIONES_DEFECTO = Object.freeze({
  carpeta: null,          // carpeta del proyecto para el «cd» inicial (null: la actual)
  tomas: Object.freeze({ lights: 0, darks: 0, flats: 0, biases: 0 }),
  camara: 'color',        // 'color' (RAW de sensor Bayer: móvil, réflex, cámara astro color),
                          // 'rgb' (fotos ya en color: JPEG, TIFF, PNG) o 'mono'
  offset: null,           // bias sintético en ADU si no hay tomas de bias (p. ej. 2048)
  cosmetica: true,        // corrección cosmética de píxeles calientes con el maestro de oscuras
  alineado: 'estrellas',  // 'estrellas', 'dos-pasadas' (permite encuadre y filtrar) o 'no'
  encuadre: 'referencia', // con dos pasadas: 'referencia', 'max', 'min' o 'cog'
  metodo: 'media',        // 'media' (con rechazo), 'mediana', 'suma', 'max' o 'min'
  rechazo: 'auto',        // 'auto' o una clave de RECHAZOS
  umbrales: null,         // [bajo, alto]; null: los de Siril para ese rechazo
  peso: null,             // null, 'ruido', 'wfwhm' o 'estrellas'
  mejores: null,          // % de luces que se apilan, las de mejor wFWHM (p. ej. 90)
  bits32: true,           // resultado en coma flotante de 32 bits
  salida: 'resultado',    // nombre del resultado (sin extensión) en la carpeta del proyecto
  voltear: true,          // guardarlo de abajo arriba como hacen los scripts oficiales
  hilos: null,            // setcpu
  memoria: null,          // setmem (fracción de la memoria libre, 0,05–0,9)
  modoBits: null,         // set16bits / set32bits: profundidad de los intermedios (null: la que tenga Siril)
  escala: 1,              // resolución de procesado: <1 reduce las luces ya calibradas (seqresample)
});

// Resoluciones de procesado que se ofrecen (E13): las fotos de 50 o 200 MP de un móvil se
// apilan mucho antes y con mucha menos memoria a la mitad o a un cuarto de lado.
export const ESCALAS = [1, 0.5, 0.25];

/**
 * Rechazo recomendado según cuántas tomas se apilan: percentil hasta 5, winsorizado hasta 49 y
 * GESD desde 50. Con 2, sin rechazo. El manual de Siril propone sigma de 7 a 14, pero con 3 sigma
 * y menos de 10 tomas no puede descartar nada (un valor suelto se aparta como mucho √n sigmas del
 * resto): un satélite se quedaba entero. Medido en docs/notas/e18c-calibracion-y-satelites.md.
 */
export function rechazoAuto(n) {
  if (n < 3) return 'ninguno';
  if (n <= 5) return 'percentil';
  if (n < 50) return 'winsorizado';
  return 'gesd';
}

const ESCALA_TEXTO = { 0.5: tr('Reducir a la mitad de resolución'), 0.25: tr('Reducir a un cuarto de resolución') };
const num = (x) => String(Number(x.toFixed(4)));
const entero = (x) => Number.isInteger(x) && x >= 0;

function comprobar(o) {
  const mal = (codigo, texto) => { throw new ErrorScript(codigo, texto); };
  for (const k of Object.keys(o)) if (!(k in OPCIONES_DEFECTO)) mal('opcion-desconocida', `Opción desconocida: ${k}.`);
  for (const k of Object.keys(o.tomas)) if (!(k in OPCIONES_DEFECTO.tomas)) mal('opcion-desconocida', `Tipo de toma desconocido: ${k}.`);
  for (const [k, v] of Object.entries(o.tomas)) if (!entero(v)) mal('valor-no-valido', `Número de tomas no válido (${k}: ${v}).`);
  if (o.carpeta !== null && !/^[\w/.-]+$/.test(o.carpeta)) mal('valor-no-valido', 'La carpeta solo puede tener letras, números, «/», «.», «_» y «-».');
  if (!/^[\w.-]{1,80}$/.test(o.salida)) mal('valor-no-valido', 'El nombre del resultado solo puede tener letras, números, «.», «_» y «-».');
  if (!['color', 'rgb', 'mono'].includes(o.camara)) mal('valor-no-valido', `Cámara no válida: ${o.camara}.`);
  if (!ALINEADOS.includes(o.alineado)) mal('valor-no-valido', `Alineado no válido: ${o.alineado}.`);
  if (!(o.encuadre in ENCUADRES)) mal('valor-no-valido', `Encuadre no válido: ${o.encuadre}.`);
  if (!(o.metodo in METODOS)) mal('valor-no-valido', `Método de apilado no válido: ${o.metodo}.`);
  if (o.rechazo !== 'auto' && !(o.rechazo in RECHAZOS)) mal('valor-no-valido', `Rechazo no válido: ${o.rechazo}.`);
  if (o.peso !== null && !(o.peso in PESOS)) mal('valor-no-valido', `Peso no válido: ${o.peso}.`);
  if (o.offset !== null && !(Number.isInteger(o.offset) && o.offset > 0 && o.offset <= 65535)) mal('valor-no-valido', 'El offset tiene que ser un entero entre 1 y 65535.');
  if (o.mejores !== null && !(Number.isFinite(o.mejores) && o.mejores > 0 && o.mejores <= 100)) mal('valor-no-valido', 'El porcentaje de mejores tomas tiene que estar entre 1 y 100.');
  if (o.hilos !== null && !(Number.isInteger(o.hilos) && o.hilos >= 1 && o.hilos <= 256)) mal('valor-no-valido', 'Los hilos tienen que ser un entero entre 1 y 256.');
  if (o.memoria !== null && !(Number.isFinite(o.memoria) && o.memoria >= 0.05 && o.memoria <= 0.9)) mal('valor-no-valido', 'La memoria tiene que estar entre 0,05 y 0,9.');
  if (o.modoBits !== null && o.modoBits !== 16 && o.modoBits !== 32) mal('valor-no-valido', 'Los bits de procesado son 16 o 32.');
  if (!ESCALAS.includes(o.escala)) mal('valor-no-valido', `La escala tiene que ser una de ${ESCALAS.join(', ')}.`);
  // combinaciones que Siril ignoraría en silencio o no puede hacer
  if (o.encuadre !== 'referencia' && o.alineado !== 'dos-pasadas') mal('incompatible', 'El encuadre solo se puede elegir con alineado en dos pasadas.');
  if (o.metodo !== 'media' && (o.rechazo !== 'auto' || o.umbrales || o.peso))
    mal('incompatible', 'El rechazo, sus umbrales y el peso solo valen con el apilado por media.');
  if (o.metodo !== 'media' && o.mejores !== null && o.alineado !== 'dos-pasadas')
    mal('incompatible', 'Elegir las mejores tomas con otro método que la media necesita alineado en dos pasadas.');
  if (o.alineado === 'no' && (o.mejores !== null || o.peso === 'wfwhm' || o.peso === 'estrellas'))
    mal('incompatible', 'Elegir las mejores tomas o pesar por estrellas necesita alinear (mide las estrellas).');
}

/**
 * Genera el script. Devuelve:
 *   { pasos: [{id, titulo, comandos}], texto, comandos, avisos, resultado, rechazo, luces }
 * pasos: los de arriba que hagan falta, más 'ajustes' (setcpu/setmem/set16bits) y 'resultado'.
 * luces: cuántas se apilarán. texto: el .ssf con comentarios. comandos: todas las líneas, en orden.
 */
export function generarScript(opciones = {}) {
  const o = { ...OPCIONES_DEFECTO, ...opciones, tomas: { ...OPCIONES_DEFECTO.tomas, ...opciones.tomas } };
  comprobar(o);
  const t = o.tomas;
  const color = o.camara === 'color';     // hay que revelar el mosaico Bayer
  const tresCanales = o.camara !== 'mono';
  const avisos = [];
  const pasos = [];
  const paso = (id, titulo, ...comandos) => pasos.push({ id, titulo, comandos });

  // con un porcentaje, Siril se queda con las que no pasan del umbral en la posición
  // floor(p·(n−1)/100) de las ordenadas (sequence_filtering.c): esa más las anteriores
  const luces = o.mejores === null ? t.lights : Math.floor((o.mejores * (t.lights - 1)) / 100) + 1;
  if (t.lights < 2) throw new ErrorScript('pocas-luces', tr('Hacen falta al menos 2 tomas de luz para apilar.'));
  if (luces < 2) throw new ErrorScript('pocas-luces', tr('Con el {p} % de {n} tomas quedan menos de 2 para apilar.', { p: o.mejores, n: t.lights }));

  const inicio = [];
  if (o.hilos !== null) inicio.push(`setcpu ${o.hilos}`);
  if (o.memoria !== null) inicio.push(`setmem ${num(o.memoria)}`);
  if (o.modoBits !== null) inicio.push(`set${o.modoBits}bits`);
  if (o.carpeta !== null) inicio.push(`cd ${o.carpeta}`);
  if (inicio.length) paso('ajustes', tr('Preparar'), ...inicio);

  // Maestro de un tipo de calibración: convertir en process/, (calibrar), apilar en masters/ y
  // volver a la carpeta del proyecto. Con una sola toma, el maestro es esa toma convertida.
  const maestro = (carpeta, base, n, entre, seq, norma, nombre) => {
    const cmds = [`cd ${carpeta}`, `convert ${base} -out=../process`, 'cd ../process', ...entre];
    if (n === 1) return { cmds: [...cmds, 'cd ..'], ruta: `${seq}_00001` };
    const rej = n >= 3 ? 'rej w 3 3' : 'rej n';
    cmds.push(`stack ${seq} ${rej} ${norma} -out=../masters/${nombre}`, 'cd ..');
    return { cmds, ruta: `../masters/${nombre}` };
  };

  // 1. Bias
  let bias = null;
  if (t.biases) {
    const m = maestro('biases', 'bias', t.biases, [], 'bias', '-nonorm', 'bias_stacked');
    paso('bias', tr('Maestro de bias ({n})', { n: t.biases }), ...m.cmds);
    bias = m.ruta;
  } else if (o.offset !== null) {
    bias = `"=${o.offset}"`;
  }

  // 2. Planas, calibradas con el bias (o el offset)
  let plana = null;
  if (t.flats) {
    if (!bias) avisos.push(tr('Las planas no tienen bias ni offset con que calibrarse: la corrección del viñeteo será aproximada.'));
    // una sola toma convertida no es una secuencia: se calibra con calibrate_single
    const calibrarPlanas = t.flats === 1 ? `calibrate_single flat_00001 -bias=${bias}` : `calibrate flat -bias=${bias}`;
    const m = bias
      ? maestro('flats', 'flat', t.flats, [calibrarPlanas], 'pp_flat', '-norm=mul', 'pp_flat_stacked')
      : maestro('flats', 'flat', t.flats, [], 'flat', '-norm=mul', 'pp_flat_stacked');
    paso('planas', tr('Maestro de planas ({n})', { n: t.flats }), ...m.cmds);
    plana = m.ruta;
  }

  // 3. Oscuras (llevan el bias dentro: con oscuras, las luces no se calibran con bias)
  let oscura = null;
  if (t.darks) {
    const m = maestro('darks', 'dark', t.darks, [], 'dark', '-nonorm', 'dark_stacked');
    paso('oscuras', tr('Maestro de oscuras ({n})', { n: t.darks }), ...m.cmds);
    oscura = m.ruta;
  }
  for (const [n, aviso] of [[t.biases, tr('Solo hay 1 toma de bias: se usa tal cual, con todo su ruido.')],
    [t.flats, tr('Solo hay 1 toma de planas: se usa tal cual, con todo su ruido.')],
    [t.darks, tr('Solo hay 1 toma de oscuras: se usa tal cual, con todo su ruido.')]])
    if (n === 1) avisos.push(aviso);

  // 4. Luces: convertir y calibrar con lo que haya
  const biasLuces = oscura ? null : (t.biases ? bias : (plana ? bias : null));
  const calibrar = Boolean(oscura || plana || biasLuces);
  let seq = 'light';
  paso('luces', tr('Convertir las luces ({n})', { n: t.lights }),
    'cd lights', `convert light${color && !calibrar ? ' -debayer' : ''} -out=../process`, 'cd ../process');
  if (calibrar) {
    const c = ['calibrate light'];
    if (biasLuces) c.push(`-bias=${biasLuces}`);
    if (oscura) c.push(`-dark=${oscura}`);
    if (plana) c.push(`-flat=${plana}`);
    if (oscura && o.cosmetica) c.push('-cc=dark');
    if (color) c.push('-cfa', ...(plana ? ['-equalize_cfa'] : []), '-debayer');
    paso('calibrar', tr('Calibrar las luces'), c.join(' '));
    seq = 'pp_light';
  }

  // 4b. Reducir: después de revelar el mosaico Bayer (reducir los píxeles del sensor sin
  // revelar mezclaría colores) y antes de alinear, que es lo que más tarda
  if (o.escala !== 1) {
    paso('reducir', ESCALA_TEXTO[o.escala], `seqresample ${seq} -scale=${o.escala} -interp=area -prefix=res_`);
    seq = `res_${seq}`;
  }

  // 5. Alinear
  const filtro = o.mejores !== null && o.mejores < 100 ? `-filter-wfwhm=${num(o.mejores)}%` : null;
  let filtroEnStack = filtro;
  if (o.alineado === 'estrellas') {
    paso('alinear', tr('Alinear por estrellas'), `register ${seq}`);
    seq = `r_${seq}`;
  } else if (o.alineado === 'dos-pasadas') {
    const aplicar = [`seqapplyreg ${seq}`];
    if (ENCUADRES[o.encuadre]) aplicar.push(`-framing=${ENCUADRES[o.encuadre]}`);
    if (filtro) aplicar.push(filtro);
    filtroEnStack = null;  // las descartadas ya no están en r_
    paso('alinear', tr('Alinear por estrellas (dos pasadas)'), `register ${seq} -2pass`, aplicar.join(' '));
    seq = `r_${seq}`;
  } else if (o.metodo !== 'max') {   // con el máximo son trazas de estrellas: se quieren sin alinear
    avisos.push(tr('Sin alinear: las tomas tienen que estar ya alineadas (montura con seguimiento y sin derivas).'));
  }

  // 6. Apilar
  const apilado = [`stack ${seq}`, METODOS[o.metodo]];
  let rechazo = null;
  if (o.metodo === 'media') {
    rechazo = o.rechazo === 'auto' ? rechazoAuto(luces) : o.rechazo;
    const r = RECHAZOS[rechazo];
    if (rechazo === 'gesd' && luces < 3) throw new ErrorScript('incompatible', tr('El rechazo GESD necesita al menos 3 tomas.'));
    apilado.push(r.letra);
    if (r.umbrales) {
      const u = o.umbrales ?? r.umbrales;
      if (!Array.isArray(u) || u.length !== 2 || !u.every((x) => Number.isFinite(x) && x >= 0 && x <= r.max))
        throw new ErrorScript('valor-no-valido', `Los umbrales de ${r.nombre} son dos números entre 0 y ${r.max}.`);
      apilado.push(num(u[0]), num(u[1]));
    }
  }
  if (o.metodo === 'media' || o.metodo === 'mediana') {
    apilado.push('-norm=addscale', '-output_norm');
    if (tresCanales) apilado.push('-rgb_equal');
  }
  if (o.peso) apilado.push(`-weight=${PESOS[o.peso]}`);
  if (filtroEnStack) apilado.push(filtroEnStack);
  if (o.bits32) apilado.push('-32b');
  apilado.push(`-out=../${o.salida}`);
  paso('apilar', luces === t.lights ? tr('Apilar {n} luces', { n: luces }) : tr('Apilar las {n} mejores de {total} luces', { n: luces, total: t.lights }),
    apilado.join(' '));

  // 7. Resultado
  const fin = ['cd ..'];
  // Con fotos de 8 bits (JPEG), el máximo y el mínimo salen en 8 bits aunque lleven -32b, y
  // autostretch los satura: pm los vuelve a leer en 32 bits
  const ocho = o.bits32 && (o.metodo === 'max' || o.metodo === 'min');
  if (o.voltear) fin.push(ocho ? `pm "$${o.salida}$"` : `load ${o.salida}`, 'mirrorx -bottomup', `save ${o.salida}`);
  fin.push('close');
  paso('resultado', tr('Guardar el resultado'), ...fin);

  const comandos = pasos.flatMap((p) => p.comandos);
  const texto = [
    '# Script generado por la app de astrofotografía (Siril)',
    `# Tomas: ${t.lights} luces, ${t.darks} oscuras, ${t.flats} planas, ${t.biases} bias · cámara ${o.camara}`,
    'requires 1.4.0',
    '',
    ...pasos.flatMap((p) => [`# ${p.titulo}`, ...p.comandos, '']),
  ].join('\n');
  return { pasos, comandos, texto, avisos, resultado: `${o.salida}.fit`, rechazo, luces };
}
