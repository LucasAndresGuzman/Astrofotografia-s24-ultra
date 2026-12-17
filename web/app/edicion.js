// edicion.js — de las opciones de edición a comandos de Siril (E10: estirado).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarlo en Node. La edición no toca resultado.fit (lineal): se aplica entera
// cada vez sobre él (o sobre una copia reducida, para la vista previa) con los comandos que
// salen de aquí. Los rangos y las comprobaciones son los de Siril (src/core/command.c):
//   autostretch [-linked] sombras fondo     fondo en [0, 1]; sombras en sigmas desde el pico
//   asinh [-human] fuerza [negro]           fuerza ≥ 1; negro en [0, 1)
//   ght -D= -B= -SP= -LP= -HP= modo         0 < D ≤ 10, 0 ≤ B ≤ 15, 0 ≤ LP ≤ SP ≤ HP ≤ 1
// E11 añadirá aquí el fondo (gradiente), la saturación y las curvas.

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
    nombre: 'Automático',
    parametros: {
      sombras: { etiqueta: 'Recorte de sombras', min: -6, max: 0, paso: 0.1, defecto: -2.8, unidad: 'σ' },
      fondo: { etiqueta: 'Brillo del fondo', min: 0.02, max: 0.6, paso: 0.01, defecto: 0.25 },
    },
    opciones: { enlazado: { etiqueta: 'Canales enlazados (conserva el color)', defecto: true } },
  },
  asinh: {
    nombre: 'Asinh',
    parametros: {
      fuerza: { etiqueta: 'Fuerza', min: 1, max: 1000, paso: 1, defecto: 50, log: true },
      negro: { etiqueta: 'Punto negro', min: 0, max: 0.2, paso: 0.001, defecto: 0 },
    },
    opciones: { humano: { etiqueta: 'Luminancia según el ojo humano', defecto: true } },
  },
  ght: {
    nombre: 'GHT',
    parametros: {
      D: { etiqueta: 'Fuerza (D)', min: 0.1, max: 10, paso: 0.1, defecto: 3 },
      B: { etiqueta: 'Concentración (B)', min: 0, max: 15, paso: 0.1, defecto: 5 },
      SP: { etiqueta: 'Punto de simetría (SP)', min: 0, max: 0.5, paso: 0.001, defecto: 0.02 },
      LP: { etiqueta: 'Proteger sombras (LP)', min: 0, max: 0.5, paso: 0.001, defecto: 0 },
      HP: { etiqueta: 'Proteger luces (HP)', min: 0, max: 1, paso: 0.01, defecto: 1 },
    },
    opciones: { color: { etiqueta: 'Color', valores: { humano: '-human', par: '-even', independiente: '-independent' }, defecto: 'humano' } },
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

/** Todos los comandos de una edición: {estirado}. E11 añadirá más pasos. */
export function comandosEdicion(edicion) {
  if (!edicion?.estirado) throw new ErrorEdicion('sin-estirado', 'La edición necesita un estirado');
  return comandosEstirado(edicion.estirado);
}

/** Resumen corto para la interfaz: «Asinh · fuerza 50 · negro 0,01». */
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
