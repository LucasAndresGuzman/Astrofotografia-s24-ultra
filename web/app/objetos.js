// objetos.js — buscar el objeto que hay cerca del centro de la foto (G2b).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// La astrometría necesita un centro aproximado (a menos de unos 10° del de verdad): la persona
// escribe lo que fotografió («orion», «m42», «cruz del sur», «sirio») y elige de la lista.
// Los objetos salen de objetos-cielo.js (tools/objetos-cielo.py, de los datos de Siril).
//   buscarObjetos(texto, {idioma, max}) → [{clave, titulo, otros, tipo, ra, dec}]
//   objetoPorClave(clave, idioma)       → el mismo objeto (para recordar el elegido)
import { OBJETOS } from './objetos-cielo.js';

const TIPOS = { m: 'messier', e: 'estrella', c: 'constelacion', o: 'otro' };
const ORDEN = { m: 0, o: 1, c: 2, e: 3 };

/** minúsculas, sin acentos, letras griegas a su nombre y «m 42» como «m42» */
const GRIEGAS = { α: 'alfa', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta',
  ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', ο: 'omicron', π: 'pi', ρ: 'rho', σ: 'sigma',
  τ: 'tau', υ: 'upsilon', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega' };
export function normalizar(x) {
  return String(x).toLowerCase()
    .replace(/[αβγδεζηθικλμνξοπρστυφχψω]/g, (g) => `${GRIEGAS[g]} `)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9*+-]+/g, ' ')
    .replace(/\b([a-z]{1,3}) (\d)/g, '$1$2')   // m 42, ngc 224, sh2 281
    .trim();
}

function ficha(o, idioma) {
  const [tipo, nombre, es, en, ra, dec, otros] = o;
  const comun = idioma === 'en' ? en : es;
  const lista = otros ? otros.split('|') : [];
  let titulo, resto;
  if (tipo === 'm') {
    titulo = comun ? `${nombre} · ${comun}` : nombre;
    resto = lista;
  } else {
    titulo = comun || nombre;
    resto = comun && comun !== nombre ? [nombre, ...lista] : lista;
  }
  return { clave: `${tipo}:${nombre}`, titulo, otros: resto, tipo: TIPOS[tipo], ra, dec };
}

// índice: para cada objeto, sus nombres normalizados
let indice = null;
function preparar() {
  indice = OBJETOS.map((o) => {
    const nombres = [o[1], o[2], o[3], ...(o[6] ? o[6].split('|') : [])].filter(Boolean).map(normalizar);
    return { o, nombres };
  });
}

function puntuar(nombres, q) {
  let mejor = Infinity;
  for (const n of nombres) {
    if (n === q) return 0;
    if (n.startsWith(q)) mejor = Math.min(mejor, 1);
    else if (n.split(' ').some((p) => p.startsWith(q))) mejor = Math.min(mejor, 2);
    else if (q.length >= 3 && n.includes(q)) mejor = Math.min(mejor, 3);
  }
  return mejor;
}

export function buscarObjetos(texto, { idioma = 'es', max = 8 } = {}) {
  const q = normalizar(texto);
  if (q.length < 2 && !/\d/.test(q)) return [];
  if (!indice) preparar();
  const palabras = q.split(' ');
  const r = [];
  for (const { o, nombres } of indice) {
    // todas las palabras tienen que estar (en cualquier nombre); la frase entera puntúa mejor
    let p = puntuar(nombres, q);
    if (p === Infinity && palabras.length > 1) {
      const ps = palabras.map((w) => puntuar(nombres.flatMap((n) => n.split(' ')), w));
      if (ps.every((x) => x <= 2)) p = 4;
    }
    if (p < Infinity) r.push([p, ORDEN[o[0]], o]);
  }
  r.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return r.slice(0, max).map(([, , o]) => ficha(o, idioma));
}

export function objetoPorClave(clave, idioma = 'es') {
  const o = OBJETOS.find((x) => `${x[0]}:${x[1]}` === clave);
  return o ? ficha(o, idioma) : null;
}
