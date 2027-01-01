// textos.prueba.js — pruebas de los textos de la interfaz en español e inglés (E15).
// Cada texto que se escribe con t()/tn() en web/app/*.js y cada texto del HTML tiene su
// traducción en textos-en.js, con las mismas {variables}; y al revés, no sobran traducciones.
// tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { EN } from '../app/textos-en.js';
import { t, tn, idioma, ponerIdioma, normalizar, traducirDom } from '../app/idioma.js';

// los módulos de la interfaz con textos (el caso «lista completa» comprueba en Node que no falta ninguno)
const ARCHIVOS = ['ajustes', 'apilado', 'app', 'clasificar', 'consola', 'copia', 'edicion', 'ejemplo', 'errores', 'exportar', 'informe', 'proyectos',
  'script-siril', 'vista-acerca', 'vista-ajustes', 'vista-astrometria', 'vista-catalogos', 'vista-consola', 'vista-copia', 'vista-editar', 'vista-exportar', 'vista-procesar', 'vista-proyecto',
  'vista-proyectos', 'vista-velocidad', 'vista-visor', 'vistas'];
// textos del HTML que se quedan igual en los dos idiomas
const IGUALES = new Set(['Siril', 'GPL-3.0-or-later', 'RGB', 'JPG', 'PNG', 'TIFF', 'FITS', 'GHT', 'Asinh', 'Richardson-Lucy', 'Wiener',
  'MTF', 'OPFS', 'σ', 'Bias', 'JPEG/TIFF', 'Mono', 'Zoom', 'Original', 'Flexible', 'Script', 'Normal']);
// cifras con su unidad: «16 bits», «4096 px», «1 GB»
const CIFRA = /^[\d\s.,×%–-]+(bits|px|[kMG]B)?$/;
// claves que solo llegan a t() en una variable (app.js: el tipo y el almacenamiento del motor)
const DINAMICAS = ['simulado (pruebas de la interfaz)'];

async function leer(rel) {
  const url = new URL(rel, import.meta.url);
  if (url.protocol === 'file:') return (await import('node:fs/promises')).readFile(url, 'utf8');
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
  return r.text();
}

const LITERAL = String.raw`'(?:[^'\\\n]|\\.)*'`;
const CADENA = String.raw`${LITERAL}(?:\s*\+\s*${LITERAL})*`;
const valor = (cadena) => [...cadena.matchAll(new RegExp(LITERAL, 'g'))]
  .map(([l]) => l.slice(1, -1).replace(/\\(.)/g, (m, c) => ({ n: '\n' })[c] ?? c)).join('');

/** Los argumentos de una llamada que empieza en codigo[i] (justo tras «(»), sin anidar. */
function argumentos(codigo, i) {
  const args = [];
  let nivel = 0, desde = i;
  for (let j = i; j < codigo.length; j++) {
    const c = codigo[j];
    if (c === "'" || c === '`' || c === '"') {   // saltar la cadena entera
      for (j++; j < codigo.length && codigo[j] !== c; j++) if (codigo[j] === '\\') j++;
    } else if ('([{'.includes(c)) nivel++;
    else if (')]}'.includes(c)) {
      if (!nivel--) { args.push(codigo.slice(desde, j)); return args; }
    } else if (c === ',' && !nivel) { args.push(codigo.slice(desde, j)); desde = j + 1; }
  }
  return args;
}

/** Las claves de un argumento: 'a' + 'b' es una; en «x ? 'a' : 'b'», las dos. */
function clavesArgumento(arg) {
  const a = arg.trim();
  if (new RegExp(`^${CADENA}$`).test(a)) return [valor(a)];
  // sin los literales que solo se comparan: t(modo === 'crear' ? …)
  const sinComparar = a.replace(new RegExp(String.raw`[!=]==?\s*${LITERAL}|${LITERAL}\s*[!=]==?`, 'g'), '');
  return [...sinComparar.matchAll(new RegExp(LITERAL, 'g'))].map(([l]) => valor(l));
}

/** Las claves literales de t('…'), tr('…') y tn(n, '…', '…') de un archivo. */
export function clavesDe(codigo) {
  const claves = [];
  for (const m of codigo.matchAll(/\b(t|tr|tn)\(/g)) {
    if (/[.\w]$/.test(codigo.slice(0, m.index))) continue;   // x.t(…), alt(…)
    const args = argumentos(codigo, m.index + m[0].length);
    for (const arg of m[1] === 'tn' ? args.slice(1, 3) : args.slice(0, 1)) claves.push(...clavesArgumento(arg));
  }
  return claves;
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', '#39': "'" };
const decodificar = (s) => s.replace(/&(\w+|#\d+);/g, (m, e) => ENTIDADES[e] ?? m);

/** Los textos del HTML que traducirDom() mira: nodos de texto y title/aria-label/placeholder/alt. */
export function textosHtml(html) {
  let h = html.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|pre|code)\b[\s\S]*?<\/\1>/g, '<x>')
    .replace(/(<svg\b[^>]*>)[\s\S]*?<\/svg>/g, '$1')   // el aria-label de un svg sí se traduce
    .replace(/<(\w+)\b[^>]*\btranslate="no"[^>]*>[\s\S]*?<\/\1>/g, '<x>');
  h = h.slice(h.indexOf('<body'));
  const textos = [];
  for (const parte of h.split(/<[^>]*>/)) textos.push(normalizar(decodificar(parte)));
  for (const [, , v] of h.matchAll(/\s(title|aria-label|placeholder|alt)="([^"]*)"/g)) textos.push(normalizar(decodificar(v)));
  return textos.filter((x) => /\p{L}/u.test(x) && !CIFRA.test(x));
}

const variables = (s) => [...s.matchAll(/\{([\p{L}\d_]+)\}/gu)].map((m) => m[1]).sort().join(',');

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function sinFaltas(lista, que) {
  if (lista.length) throw new Error(`${que} (${lista.length}): ${lista.slice(0, 8).map((x) => `«${x}»`).join(', ')}`);
}

let todas = null;
async function claves() {
  if (todas) return todas;
  const js = {};
  for (const a of ARCHIVOS) js[a] = clavesDe(await leer(`../app/${a}.js`));
  return (todas = { js, html: textosHtml(await leer('../app/index.html')) });
}

const casos = {
  async 'lista completa de módulos con textos'() {
    const url = new URL('../app/', import.meta.url);
    if (url.protocol !== 'file:') return;   // en el navegador no se puede listar la carpeta
    const fs = await import('node:fs/promises');
    const conTextos = [];
    for (const f of await fs.readdir(url)) {
      if (f.endsWith('.js') && !['idioma.js', 'textos-en.js'].includes(f) &&
        /from '\.\/idioma\.js'/.test(await fs.readFile(new URL(f, url), 'utf8'))) conTextos.push(f.slice(0, -3));
    }
    igual(conTextos.sort(), [...ARCHIVOS].sort(), 'archivos que importan idioma.js');
  },

  async 'cada t()/tn() del código tiene traducción'() {
    const { js } = await claves();
    const faltan = Object.entries(js).flatMap(([a, l]) => l.filter((k) => !(k in EN)).map((k) => `${a}: ${k}`));
    sinFaltas(faltan, 'sin traducir');
    if (Object.values(js).flat().length < 300) throw new Error('se encontraron muy pocas claves: ¿falla clavesDe()?');
  },

  async 'cada texto del HTML tiene traducción'() {
    const { html } = await claves();
    sinFaltas([...new Set(html.filter((x) => !(x in EN) && !IGUALES.has(x)))], 'sin traducir');
  },

  async 'no sobran traducciones'() {
    const { js, html } = await claves();
    const usadas = new Set([...Object.values(js).flat(), ...html, ...DINAMICAS]);
    sinFaltas(Object.keys(EN).filter((k) => !usadas.has(k)), 'traducciones que no usa nadie');
  },

  'las mismas {variables} en los dos idiomas'() {
    sinFaltas(Object.entries(EN).filter(([k, v]) => variables(k) !== variables(v)).map(([k]) => k), 'variables distintas');
    sinFaltas(Object.entries(EN).filter(([k, v]) => !v.trim() || (v === k && /\p{L}{4}/u.test(k) && !IGUALES.has(k)))
      .map(([k]) => k), 'traducción vacía o igual al español');
  },

  'clavesDe() y textosHtml() leen bien'() {
    igual(clavesDe("x = t('Hola {n}', { n }); tr('a ' +\n  'b'); tn(lista.length, '1 foto', '{n} fotos'); tn(f(x), 'u', 'v', { a: 1 }); t(m === 'x' ? 'Sí' : 'No'); a.t('nada'); alt('nada');"),
      ['Hola {n}', 'a b', '1 foto', '{n} fotos', 'u', 'v', 'Sí', 'No'], 'claves');
    igual(textosHtml('<head><title>No</title></head><body><p title="Uno &amp; dos">  Tres\n  cuatro <b>cinco</b></p>' +
      '<span translate="no">Nombre</span><script>no()</script><pre>registro</pre> 12 </body>'),
    ['Tres cuatro', 'cinco', 'Uno & dos'], 'html');
  },

  't(), tn() y el contexto tras «|»'() {
    const antes = idioma();
    try {
      ponerIdioma('es');
      igual([t('Ajustes'), t('luz|una'), t('{n} hilos', { n: 4 }), tn(1, '{n} hilo', '{n} hilos'), tn(3, '{n} hilo', '{n} hilos')],
        ['Ajustes', 'luz', '4 hilos', '1 hilo', '3 hilos'], 'español');
      ponerIdioma('en');
      igual([t('Ajustes'), t('luz|una'), t('luz'), t('{n} hilos', { n: 4 }), tn(1, '{n} hilo', '{n} hilos'), t('texto que no está')],
        ['Settings', 'light', 'lights', '4 threads', '1 thread', 'texto que no está'], 'inglés');
      igual(t('Falta {x}', {}), 'Falta {x}', 'variable sin valor');
      igual(t('{tamaño} y {año}', { tamaño: '5 MB', año: 2026 }), '5 MB y 2026', 'variables con ñ');
      ponerIdioma('fr');
      igual(idioma(), 'es', 'idioma desconocido → español');
    } finally {
      ponerIdioma(antes);
    }
  },

  async 'traducirDom() en el navegador'() {
    if (!globalThis.document) return;
    const antes = idioma();
    const div = document.createElement('div');
    div.innerHTML = '<p title="Ajustes"> Proyectos </p><span translate="no">Ajustes</span><b>Otra cosa</b>';
    try {
      ponerIdioma('en');
      traducirDom(div);
      igual([div.querySelector('p').textContent, div.querySelector('p').title, div.querySelector('span').textContent,
        div.querySelector('b').textContent], [' Projects ', 'Settings', 'Ajustes', 'Otra cosa'], 'traducido');
    } finally {
      ponerIdioma(antes);
      document.documentElement.lang = antes;
    }
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
