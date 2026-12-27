// edicion.js — de las opciones de edición a comandos de Siril (E10: estirado; E11: fondo, color y curvas).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarlo en Node. La edición no toca resultado.fit (lineal): se aplica entera
// cada vez sobre él (o sobre una copia reducida, para la vista previa) con los comandos que
// salen de aquí. Los rangos y las comprobaciones son los de Siril (src/core/command.c):
//   autostretch [-linked] sombras fondo     fondo en [0, 1]; sombras en sigmas desde el pico
//   asinh [-human] fuerza [negro]           fuerza ≥ 1; negro en [0, 1)
//   ght -D= -B= -SP= -LP= -HP= modo         0 < D ≤ 10, 0 ≤ B ≤ 15, 0 ≤ LP ≤ SP ≤ HP ≤ 1
//   subsky -auto -scale=E -simplified -degree=2   E en [1, 10]  (modelo automático, sin muestras)
//   subsky grado -samples=N -tolerance=T    grado 1…4, N > 1, T ≥ 0  (polinomio)
//   subsky -rbf -smooth=S -points=x,y;x,y…  muestras puestas a mano (H3, parche 0017); también con
//                                           grado en vez de -rbf; x, y en [0, 1] desde arriba a la izquierda
//   satu cantidad [umbral]                  umbral ≥ 0 (la herramienta de Siril: cantidad −1…1, umbral 0…2)
//   curves [-channel=l|s] x,y x,y …         puntos en [0, 1] con x creciente (parche 0012)
//   mask_from_channel -channel=0 -bitdepth=8 -filename=F [-invert]   la zona pintada (H3b); después,
//                                           «curves … -mask» y «satu … -mask» solo cambian la zona
// Una edición son cinco pasos, en este orden: fondo (sobre la imagen lineal), estirado, color, curvas y
// zona pintada. Cada paso es {metodo, ...valores}; todos menos el estirado, en su valor neutro, no dan comandos.
// La nitidez (deconvolución, G4b) es un paso «de base»: tarda, así que no entra en
// comandosEdicion; la vista previa la hace al preparar la copia reducida (comandosNitidez).
// La reducción de ruido (G5b) también es de base, después de la nitidez (comandosLimpieza).
// Antes de todo puede ir la calibración del color (G3b): {metodo: 'no' | 'pcc'}. No entra en
// comandosEdicion porque la vista previa la hace una sola vez, al preparar la copia reducida.

import { t } from './idioma.js';
import { comandosPsf, comandosDeconvolucion } from './deconvolucion.js';
import { comandosRuido } from './ruido.js';
import { hayPintado, ARCHIVO_MASCARA } from './mascara.js';

export class ErrorEdicion extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** Métodos de estirado: valores por defecto y rango de cada deslizador. `log`: el deslizador
 *  se mueve en escala logarítmica (la fuerza del asinh va de 1 a 1000). */
export const ESTIRADOS = {
  auto: {
    nombre: t('Automático'),
    parametros: {
      sombras: { etiqueta: t('Recorte de sombras'), min: -6, max: 0, paso: 0.1, defecto: -2.8, unidad: 'σ' },
      fondo: { etiqueta: t('Brillo del fondo'), min: 0.02, max: 0.6, paso: 0.01, defecto: 0.25 },
    },
    opciones: { enlazado: { etiqueta: t('Canales enlazados (conserva el color)'), defecto: true } },
  },
  asinh: {
    nombre: 'Asinh',
    parametros: {
      fuerza: { etiqueta: t('Fuerza'), min: 1, max: 1000, paso: 1, defecto: 50, log: true },
      negro: { etiqueta: t('Punto negro'), min: 0, max: 0.2, paso: 0.001, defecto: 0 },
    },
    opciones: { humano: { etiqueta: t('Luminancia según el ojo humano'), defecto: true } },
  },
  ght: {
    nombre: 'GHT',
    parametros: {
      D: { etiqueta: t('Fuerza (D)'), min: 0.1, max: 10, paso: 0.1, defecto: 3 },
      B: { etiqueta: t('Concentración (B)'), min: 0, max: 15, paso: 0.1, defecto: 5 },
      SP: { etiqueta: t('Punto de simetría (SP)'), min: 0, max: 0.5, paso: 0.001, defecto: 0.02 },
      LP: { etiqueta: t('Proteger sombras (LP)'), min: 0, max: 0.5, paso: 0.001, defecto: 0 },
      HP: { etiqueta: t('Proteger luces (HP)'), min: 0, max: 1, paso: 0.01, defecto: 1 },
    },
    opciones: { color: { etiqueta: t('Color'), valores: { humano: '-human', par: '-even', independiente: '-independent' }, defecto: 'humano' } },
  },
};

/** Opciones por defecto de un método: {metodo, ...parámetros, ...opciones}. */
export function estiradoPorDefecto(metodo = 'auto') {
  const m = ESTIRADOS[metodo];
  if (!m) throw new ErrorEdicion('metodo-desconocido', `Método de estirado desconocido: ${metodo}`);
  const r = { metodo };
  for (const [k, p] of Object.entries(m.parametros)) r[k] = p.defecto;
  for (const [k, o] of Object.entries(m.opciones)) r[k] = o.defecto;
  return r;
}

/** Número para un comando de Siril: con punto, sin ceros de más ni notación de la locale. */
export function numero(x) {
  if (!Number.isFinite(x)) throw new ErrorEdicion('valor-no-valido', `Valor no válido: ${x}`);
  const r = Number(x.toPrecision(6));
  return Object.is(r, -0) ? '0' : String(r);
}

function comprobar(cond, campo, texto) {
  if (!cond) throw new ErrorEdicion('valor-no-valido', `${campo}: ${texto}`);
}

/** Comandos de Siril de un estirado (sin load ni save). */
export function comandosEstirado(e) {
  const m = ESTIRADOS[e?.metodo];
  if (!m) throw new ErrorEdicion('metodo-desconocido', `Método de estirado desconocido: ${e?.metodo}`);
  for (const k of Object.keys(e)) {
    if (k !== 'metodo' && !(k in m.parametros) && !(k in m.opciones))
      throw new ErrorEdicion('opcion-desconocida', `Opción desconocida para ${m.nombre}: ${k}`);
  }
  const v = { ...estiradoPorDefecto(e.metodo), ...e };
  for (const k of Object.keys(m.parametros)) comprobar(Number.isFinite(v[k]), k, 'tiene que ser un número');
  if (e.metodo === 'auto') {
    comprobar(v.fondo >= 0 && v.fondo <= 1, 'fondo', 'entre 0 y 1');
    return [['autostretch', v.enlazado ? '-linked' : null, numero(v.sombras), numero(v.fondo)].filter(Boolean).join(' ')];
  }
  if (e.metodo === 'asinh') {
    comprobar(v.fuerza >= 1, 'fuerza', 'al menos 1');
    comprobar(v.negro >= 0 && v.negro < 1, 'negro', 'entre 0 y 1');
    return [['asinh', v.humano ? '-human' : null, numero(v.fuerza), numero(v.negro)].filter(Boolean).join(' ')];
  }
  comprobar(v.D > 0 && v.D <= 10, 'D', 'mayor que 0 y como mucho 10');
  comprobar(v.B >= 0 && v.B <= 15, 'B', 'entre 0 y 15');
  comprobar(v.SP >= 0 && v.SP <= 1, 'SP', 'entre 0 y 1');
  comprobar(v.LP >= 0 && v.LP <= v.SP, 'LP', 'entre 0 y SP');
  comprobar(v.HP >= v.SP && v.HP <= 1, 'HP', 'entre SP y 1');
  const modo = m.opciones.color.valores[v.color];
  if (!modo) throw new ErrorEdicion('valor-no-valido', `color: ${v.color}`);
  return [`ght -D=${numero(v.D)} -B=${numero(v.B)} -SP=${numero(v.SP)} -LP=${numero(v.LP)} -HP=${numero(v.HP)} ${modo}`];
}

/** Ajusta LP y HP al mover SP (Siril exige LP ≤ SP ≤ HP): devuelve una copia. */
export function ajustarGht(e, cambiado) {
  const r = { ...e };
  if (cambiado === 'LP' && r.LP > r.SP) r.SP = r.LP;
  if (cambiado === 'HP' && r.HP < r.SP) r.SP = r.HP;
  if (r.LP > r.SP) r.LP = r.SP;
  if (r.HP < r.SP) r.HP = r.SP;
  return r;
}


/** Resumen del estirado para la interfaz: «Asinh · fuerza 50 · negro 0,01». */
export function describir(e) {
  const m = ESTIRADOS[e.metodo];
  const num = (x) => numero(x).replace('.', ',');
  return [m.nombre, ...Object.entries(m.parametros).map(([k, p]) => `${p.etiqueta.toLowerCase()} ${num(e[k])}`)].join(' · ');
}

/** Posición de un deslizador (0…1000) ↔ valor, en escala lineal o logarítmica. */
export function aValor(p, pos) {
  const f = pos / 1000;
  const v = p.log ? p.min * (p.max / p.min) ** f : p.min + (p.max - p.min) * f;
  return Math.min(p.max, Math.max(p.min, Math.round(v / p.paso) * p.paso));
}
export function aPosicion(p, valor) {
  const v = Math.min(p.max, Math.max(p.min, valor));
  return Math.round(1000 * (p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min)));
}

// ── E11: fondo, color y curvas ──────────────────────────────────────────────

/** Quitar el gradiente del fondo (antes de estirar, con la imagen lineal). */
export const FONDOS = {
  no: { nombre: t('No quitar'), parametros: {}, opciones: {} },
  auto: {
    nombre: t('Automático'),
    parametros: { escala: { etiqueta: t('Suavidad del modelo'), min: 1, max: 10, paso: 0.5, defecto: 5 } },
    opciones: {},
  },
  poli: {
    nombre: t('Polinomio'),
    parametros: {
      grado: { etiqueta: t('Grado'), min: 1, max: 4, paso: 1, defecto: 1 },
      muestras: { etiqueta: t('Muestras por línea'), min: 5, max: 60, paso: 1, defecto: 20 },
      tolerancia: { etiqueta: t('Tolerancia'), min: 0.1, max: 5, paso: 0.1, defecto: 1, unidad: 'MAD' },
    },
    opciones: {},
  },
  // H3: las muestras las pone el usuario sobre la vista previa. listas: valores que no son ni
  // deslizador ni opción (los puntos, [[x, y], …])
  mano: {
    nombre: t('A mano'),
    parametros: { suavidad: { etiqueta: t('Suavidad'), min: 0, max: 1, paso: 0.01, defecto: 0.5, soloSi: { forma: 'flexible' } } },
    opciones: { forma: { etiqueta: t('Forma del fondo'), valores: { flexible: '-rbf', plano: '1', curvo: '2' }, defecto: 'flexible', primero: true } },
    listas: ['puntos'],
  },
};
/** Puntos distintos que necesita Siril para cada forma. */
const PUNTOS_MINIMOS = { flexible: 3, plano: 3, curvo: 6 };
export const puntosNecesarios = (forma) => PUNTOS_MINIMOS[forma] ?? 3;

/** Saturación (después de estirar). Un solo método. */
export const COLORES = {
  si: {
    nombre: t('Color'),
    parametros: {
      saturacion: { etiqueta: t('Saturación'), min: -1, max: 1, paso: 0.01, defecto: 0 },
      umbral: { etiqueta: t('Proteger el fondo'), min: 0, max: 2, paso: 0.05, defecto: 1 },
    },
    opciones: {},
  },
};

/** Curvas: tres puntos (x = 0,25, 0,5 y 0,75) más los extremos fijos 0,0 y 1,1. */
export const X_CURVA = { sombras: 0.25, medios: 0.5, luces: 0.75 };
export const CURVAS = {
  si: {
    nombre: t('Curvas'),
    parametros: {
      sombras: { etiqueta: t('Sombras'), min: 0, max: 1, paso: 0.005, defecto: 0.25 },
      medios: { etiqueta: t('Medios tonos'), min: 0, max: 1, paso: 0.005, defecto: 0.5 },
      luces: { etiqueta: t('Luces'), min: 0, max: 1, paso: 0.005, defecto: 0.75 },
    },
    opciones: { canal: { etiqueta: t('Canal'), valores: { todos: null, luminancia: '-channel=l', saturacion: '-channel=s' }, defecto: 'todos' } },
  },
};

/** Zona pintada (H3b): brillo, contraste y saturación solo dentro (o fuera) de lo pintado. */
export const ZONAS = {
  no: { nombre: t('No'), parametros: {}, opciones: {} },
  si: {
    nombre: t('Pintar'),
    parametros: {
      brillo: { etiqueta: t('Brillo'), min: -1, max: 1, paso: 0.01, defecto: 0 },
      contraste: { etiqueta: t('Contraste'), min: -1, max: 1, paso: 0.01, defecto: 0 },
      saturacion: { etiqueta: t('Saturación'), min: -1, max: 1, paso: 0.01, defecto: 0 },
      borde: { etiqueta: t('Borde suave'), min: 0, max: 1, paso: 0.01, defecto: 0.25 },
    },
    opciones: { donde: { etiqueta: t('Dónde se aplica'), valores: { dentro: null, fuera: '-invert' }, defecto: 'dentro', primero: true } },
    listas: ['trazos'],
  },
};

/** Nitidez: deconvolución (G4) con la PSF de las estrellas o una gaussiana. soloSi: el
 *  deslizador solo se ve con esa opción; primero: la opción va antes de los deslizadores. */
const PSF = { etiqueta: t('Forma de las estrellas (PSF)'), valores: { estrellas: 'estrellas', gauss: 'gauss' }, defecto: 'estrellas', primero: true };
const FWHM = { etiqueta: t('Ancho de la gaussiana (FWHM)'), min: 1, max: 10, paso: 0.1, defecto: 3, unidad: 'px', soloSi: { psf: 'gauss' } };
export const NITIDECES = {
  no: { nombre: t('No'), parametros: {}, opciones: {} },
  rl: {
    nombre: 'Richardson-Lucy',
    parametros: { fwhm: FWHM, iteraciones: { etiqueta: t('Iteraciones'), min: 1, max: 50, paso: 1, defecto: 10 } },
    opciones: { psf: PSF, suavizar: { etiqueta: t('Suavizar el ruido (regularización)'), defecto: false } },
  },
  wiener: {
    nombre: 'Wiener',
    parametros: { fwhm: FWHM, detalle: { etiqueta: t('Detalle'), min: 50, max: 5000, paso: 10, defecto: 500, log: true } },
    opciones: { psf: PSF },
  },
};

/** Reducción de ruido (G5): preajustes de denoise (NL-Bayes), y «Más detalle» (DA3D). */
const MAS_DETALLE = { detalle: { etiqueta: t('Más detalle (DA3D: 5 a 10 veces más lento)'), defecto: false } };
export const RUIDOS = {
  no: { nombre: t('No'), parametros: {}, opciones: {} },
  suave: { nombre: t('Suave'), parametros: {}, opciones: MAS_DETALLE },
  media: { nombre: t('Media'), parametros: {}, opciones: MAS_DETALLE },
  fuerte: { nombre: t('Fuerte'), parametros: {}, opciones: MAS_DETALLE },
};

/** Los pasos de una edición, en el orden en que se aplican. base: se aplica a la copia de la
 *  vista previa al prepararla, no en cada vista previa. */
export const PASOS = {
  fondo: { nombre: t('Fondo'), metodos: FONDOS, defecto: 'no' },
  nitidez: { nombre: t('Nitidez'), metodos: NITIDECES, defecto: 'no', base: true },
  ruido: { nombre: t('Ruido'), metodos: RUIDOS, defecto: 'no', base: true },
  estirado: { nombre: t('Estirado'), metodos: ESTIRADOS, defecto: 'auto' },
  color: { nombre: t('Color'), metodos: COLORES, defecto: 'si' },
  curvas: { nombre: t('Curvas'), metodos: CURVAS, defecto: 'si' },
  zona: { nombre: t('Zona pintada'), metodos: ZONAS, defecto: 'no' },
};

/** Valores por defecto de un paso: {metodo, ...parámetros, ...opciones}. */
export function pasoPorDefecto(paso, metodo = PASOS[paso]?.defecto) {
  const m = PASOS[paso]?.metodos[metodo];
  if (!m) throw new ErrorEdicion('metodo-desconocido', `${PASOS[paso]?.nombre ?? paso}: método desconocido ${metodo}`);
  const r = { metodo };
  for (const [k, p] of Object.entries(m.parametros)) r[k] = p.defecto;
  for (const [k, o] of Object.entries(m.opciones)) r[k] = o.defecto;
  for (const k of m.listas ?? []) r[k] = [];
  return r;
}

/** Completa un paso con sus valores por defecto y comprueba que no traiga nada raro. */
function completar(paso, e) {
  const m = PASOS[paso].metodos[e?.metodo ?? PASOS[paso].defecto];
  if (!m) throw new ErrorEdicion('metodo-desconocido', `${PASOS[paso].nombre}: método desconocido ${e?.metodo}`);
  for (const k of Object.keys(e ?? {})) {
    if (k !== 'metodo' && !(k in m.parametros) && !(k in m.opciones) && !m.listas?.includes(k))
      throw new ErrorEdicion('opcion-desconocida', `Opción desconocida para ${m.nombre}: ${k}`);
  }
  const v = { ...pasoPorDefecto(paso, e?.metodo ?? PASOS[paso].defecto), ...e };
  for (const k of Object.keys(m.parametros)) comprobar(Number.isFinite(v[k]), k, 'tiene que ser un número');
  return v;
}

export function comandosFondo(e) {
  const v = completar('fondo', e);
  if (v.metodo === 'no') return [];
  if (v.metodo === 'auto') {
    comprobar(v.escala >= 1 && v.escala <= 10, 'escala', 'entre 1 y 10');
    // -simplified: quita antes un polinomio rígido. Sin él, un gradiente fuerte pasa por estructura y se
    // queda, y más en la vista previa (menos ruido) que en la foto entera (I3, docs/notas/i3-tienda.md)
    return [`subsky -auto -scale=${numero(v.escala)} -simplified -degree=2`];
  }
  if (v.metodo === 'mano') {
    const forma = FONDOS.mano.opciones.forma.valores[v.forma];
    if (!forma) throw new ErrorEdicion('valor-no-valido', `forma: ${v.forma}`);
    comprobar(v.suavidad >= 0 && v.suavidad <= 1, 'suavidad', 'entre 0 y 1');
    comprobar(Array.isArray(v.puntos) && v.puntos.every((p) => p?.length === 2 && p.every((c) => Number.isFinite(c) && c >= 0 && c <= 1)),
      'puntos', 'pares de números entre 0 y 1');
    // con pocos puntos todavía no se puede calcular: el fondo se deja como está
    if (v.puntos.length < puntosNecesarios(v.forma)) return [];
    return [['subsky', forma, v.forma === 'flexible' ? `-smooth=${numero(v.suavidad)}` : null,
      `-points=${v.puntos.map(([x, y]) => `${numero(x)},${numero(y)}`).join(';')}`].filter(Boolean).join(' ')];
  }
  comprobar(Number.isInteger(v.grado) && v.grado >= 1 && v.grado <= 4, 'grado', 'entero entre 1 y 4');
  comprobar(Number.isInteger(v.muestras) && v.muestras > 1, 'muestras', 'entero mayor que 1');
  comprobar(v.tolerancia >= 0, 'tolerancia', 'no negativa');
  return [`subsky ${v.grado} -samples=${v.muestras} -tolerance=${numero(v.tolerancia)}`];
}

export function comandosColor(e) {
  const v = completar('color', e);
  comprobar(v.saturacion >= -1 && v.saturacion <= 1, 'saturacion', 'entre −1 y 1');
  comprobar(v.umbral >= 0, 'umbral', 'no negativo');
  return Math.abs(v.saturacion) < 1e-9 ? [] : [`satu ${numero(v.saturacion)} ${numero(v.umbral)}`];
}

/** Puntos de la curva, con los extremos: [[0,0], [0.25, y], [0.5, y], [0.75, y], [1,1]]. */
export function puntosCurva(e) {
  const v = completar('curvas', e);
  for (const k of Object.keys(X_CURVA)) comprobar(v[k] >= 0 && v[k] <= 1, k, 'entre 0 y 1');
  return [[0, 0], ...Object.entries(X_CURVA).map(([k, x]) => [x, v[k]]), [1, 1]];
}

export function comandosCurvas(e) {
  const v = completar('curvas', e);
  const canal = CURVAS.si.opciones.canal.valores[v.canal];
  if (canal === undefined) throw new ErrorEdicion('valor-no-valido', `canal: ${v.canal}`);
  const puntos = puntosCurva(v);
  if (puntos.every(([x, y]) => Math.abs(x - y) < 1e-9)) return [];
  return [['curves', canal, ...puntos.map(([x, y]) => `${numero(x)},${numero(y)}`)].filter(Boolean).join(' ')];
}

/** La curva de la zona: el brillo arquea la diagonal y el contraste le da forma de S. */
export function puntosZona({ brillo, contraste }) {
  return [0, 0.25, 0.5, 0.75, 1].map((x) => [x, Math.min(1, Math.max(0, x + x * (1 - x) * (0.9 * brillo + 1.2 * contraste * (2 * x - 1))))]);
}

/** Lo que cambia dentro (o fuera) de lo pintado; sin nada pintado o en cero, nada. La máscara
 *  (ARCHIVO_MASCARA, en la carpeta del proyecto) tiene que estar escrita antes. */
export function comandosZona(e) {
  const v = completar('zona', e);
  if (v.metodo === 'no') return [];
  for (const k of ['brillo', 'contraste', 'saturacion']) comprobar(v[k] >= -1 && v[k] <= 1, k, 'entre −1 y 1');
  comprobar(v.borde >= 0 && v.borde <= 1, 'borde', 'entre 0 y 1');
  const { valores } = ZONAS.si.opciones.donde;
  if (!(v.donde in valores)) throw new ErrorEdicion('valor-no-valido', `donde: ${v.donde}`);
  comprobar(Array.isArray(v.trazos), 'trazos', 'una lista');
  const cambios = [];
  if (Math.abs(v.brillo) > 1e-9 || Math.abs(v.contraste) > 1e-9)
    cambios.push(`curves ${puntosZona(v).map(([x, y]) => `${numero(x)},${numero(y)}`).join(' ')} -mask`);
  if (Math.abs(v.saturacion) > 1e-9) cambios.push(`satu ${numero(v.saturacion)} 0 -mask`);
  if (!cambios.length || !hayPintado(v.trazos)) return [];
  return [['mask_from_channel -channel=0 -bitdepth=8', `-filename=${ARCHIVO_MASCARA}`, valores[v.donde]].filter(Boolean).join(' '), ...cambios, 'clear_mask'];
}

/** La misma interpolación que Siril (spline cúbico natural, curve_transform.c), recortada a
 *  [0, 1]: para dibujar la curva. Devuelve y(x). */
export function splineCurva(puntos) {
  const n = puntos.length;
  const x = puntos.map((p) => p[0]);
  const y = puntos.map((p) => p[1]);
  const h = [], alfa = [], l = [1], mu = [0], z = [0], b = [], c = [], d = [];
  for (let i = 0; i < n - 1; i++) h[i] = x[i + 1] - x[i];
  for (let i = 1; i < n - 1; i++) alfa[i] = (3 / h[i]) * (y[i + 1] - y[i]) - (3 / h[i - 1]) * (y[i] - y[i - 1]);
  for (let i = 1; i < n - 1; i++) {
    l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1];
    mu[i] = h[i] / l[i];
    z[i] = (alfa[i] - h[i - 1] * z[i - 1]) / l[i];
  }
  c[n - 1] = 0;
  for (let j = n - 2; j >= 0; j--) {
    c[j] = (z[j] ?? 0) - (mu[j] ?? 0) * c[j + 1];
    b[j] = (y[j + 1] - y[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3;
    d[j] = (c[j + 1] - c[j]) / (3 * h[j]);
  }
  return (t) => {
    if (t >= x[n - 1]) return y[n - 1];
    if (t <= x[0]) return y[0];
    let i = 0;
    while (i < n - 1 && t > x[i + 1]) i++;
    const s = t - x[i];
    return Math.min(1, Math.max(0, y[i] + b[i] * s + c[i] * s * s + d[i] * s * s * s));
  };
}

/** Comandos de la nitidez: [PSF, deconvolución] o []. escala: la de la copia reducida de la
 *  vista previa (la FWHM de la gaussiana está en píxeles del resultado entero). */
export function comandosNitidez(e, escala = 1) {
  const v = completar('nitidez', e);
  if (v.metodo === 'no') return [];
  comprobar(Number.isFinite(escala) && escala > 0 && escala <= 1, 'escala', 'entre 0 y 1');
  comprobar(v.fwhm >= FWHM.min && v.fwhm <= FWHM.max, 'fwhm', `entre ${FWHM.min} y ${FWHM.max} px`);
  const d = { metodo: v.metodo, psf: v.psf, ...(v.psf === 'gauss' ? { fwhm: Number((v.fwhm * escala).toPrecision(4)) } : {}) };
  if (v.metodo === 'rl') Object.assign(d, { iteraciones: v.iteraciones, regularizar: v.suavizar });
  else d.alpha = v.detalle;
  return [...comandosPsf(d), ...comandosDeconvolucion(d)];
}

/** Comandos de la reducción de ruido: [denoise …] o []. */
export function comandosLimpieza(e) {
  const v = completar('ruido', e);
  return v.metodo === 'no' ? [] : comandosRuido({ nivel: v.metodo, detalle: v.detalle });
}

/** Todos los comandos de una edición {fondo?, estirado, color?, curvas?, zona?}, en orden. */
export function comandosEdicion(edicion) {
  if (!edicion?.estirado) throw new ErrorEdicion('sin-estirado', 'La edición necesita un estirado');
  return [
    ...(edicion.fondo ? comandosFondo(edicion.fondo) : []),
    ...comandosEstirado(edicion.estirado),
    ...(edicion.color ? comandosColor(edicion.color) : []),
    ...(edicion.curvas ? comandosCurvas(edicion.curvas) : []),
    ...(edicion.zona ? comandosZona(edicion.zona) : []),
  ];
}

/** Calibración del color antes de editar (G3b): pcc necesita la foto resuelta (G2) y los
 *  catálogos (las líneas «set» de comandosCatalogos van delante). */
export const CALIBRACIONES = {
  no: { nombre: t('No') },
  pcc: { nombre: 'PCC' },
};

export function comandosCalibracion(c) {
  const metodo = c?.metodo ?? 'no';
  if (!CALIBRACIONES[metodo]) throw new ErrorEdicion('metodo-desconocido', `Color fotométrico: método desconocido ${metodo}`);
  return metodo === 'pcc' ? ['pcc'] : [];
}

/** Resumen de una edición: {corto: «GHT + fondo + curvas», largo: con los valores}. Acepta
 *  también lo que guardaba E10 (solo el estirado, con su método arriba). */
export function resumirEdicion(edicion) {
  const ed = edicion?.estirado ? edicion : { estirado: edicion };
  const num = (x) => numero(x).replace('.', ',');
  const corto = [ESTIRADOS[ed.estirado.metodo]?.nombre ?? ed.estirado.metodo];
  const largo = [describir(completar('estirado', ed.estirado))];
  if (ed.fondo && ed.fondo.metodo !== 'no' && comandosFondo(ed.fondo).length) {
    const f = completar('fondo', ed.fondo);
    corto.push(t('fondo'));
    largo.unshift(f.metodo === 'auto' ? t('Fondo automático · suavidad {escala}', { escala: num(f.escala) })
      : f.metodo === 'mano' ? t('Fondo con {n} puntos a mano · {forma}', { n: f.puntos.length,
        forma: { flexible: t('flexible, suavidad {s}', { s: num(f.suavidad) }), plano: t('plano'), curvo: t('curvo') }[f.forma] })
      : t('Fondo polinomio · grado {grado} · {muestras} muestras · tolerancia {tolerancia}',
        { grado: f.grado, muestras: f.muestras, tolerancia: num(f.tolerancia) }));
  }
  if (ed.nitidez && ed.nitidez.metodo !== 'no') {
    const n = completar('nitidez', ed.nitidez);
    corto.push(t('nitidez'));
    const psf = n.psf === 'gauss' ? t('PSF gaussiana de {f} px', { f: num(n.fwhm) }) : t('PSF de las estrellas');
    largo.splice(largo.length - 1, 0, n.metodo === 'rl'
      ? t('Nitidez Richardson-Lucy · {n} iteraciones · {psf}', { n: n.iteraciones, psf }) + (n.suavizar ? ` · ${t('suavizado')}` : '')
      : t('Nitidez Wiener · detalle {d} · {psf}', { d: num(n.detalle), psf }));
  }
  if (ed.ruido && ed.ruido.metodo !== 'no') {
    const r = completar('ruido', ed.ruido);
    corto.push(t('ruido'));
    largo.splice(largo.length - 1, 0, t('Reducción de ruido {nivel}', { nivel: RUIDOS[r.metodo].nombre.toLowerCase() }) + (r.detalle ? ` · ${t('más detalle')}` : ''));
  }
  if (ed.color && comandosColor(ed.color).length) {
    const c = completar('color', ed.color);
    corto.push(t('color'));
    largo.push(t('Saturación {s} · proteger el fondo {u}', { s: `${c.saturacion > 0 ? '+' : ''}${num(c.saturacion)}`, u: num(c.umbral) }));
  }
  if (ed.curvas && comandosCurvas(ed.curvas).length) {
    const c = completar('curvas', ed.curvas);
    const canal = { todos: 'RGB', luminancia: t('luminancia'), saturacion: t('saturación') }[c.canal];
    corto.push(t('curvas'));
    largo.push(`${t('Curvas')} (${canal}) · ${Object.keys(X_CURVA).map((k) => num(c[k])).join(' · ')}`);
  }
  if (ed.zona && comandosZona(ed.zona).length) {
    const z = completar('zona', ed.zona);
    const con = (x) => `${x > 0 ? '+' : ''}${num(x)}`;
    corto.push(t('zona'));
    largo.push([z.donde === 'fuera' ? t('Fuera de la zona pintada') : t('Zona pintada'),
      ...['brillo', 'contraste', 'saturacion'].filter((k) => Math.abs(z[k]) > 1e-9)
        .map((k) => `${ZONAS.si.parametros[k].etiqueta.toLowerCase()} ${con(z[k])}`)].join(' · '));
  }
  if (ed.calibracion?.metodo === 'pcc') {
    corto.unshift('PCC');
    const k = ed.calibracion.factores;
    largo.unshift(Array.isArray(k) && k.length === 3
      ? t('Color fotométrico (PCC) · R {r} · G {g} · B {b}', { r: k[0].toFixed(3).replace('.', ','), g: k[1].toFixed(3).replace('.', ','), b: k[2].toFixed(3).replace('.', ',') })
      : t('Color fotométrico (PCC)'));
  }
  return { corto: corto.join(' + '), largo: largo.join('; ') };
}
