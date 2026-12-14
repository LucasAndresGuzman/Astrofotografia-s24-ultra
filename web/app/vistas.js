// vistas.js — navegación entre las vistas de la interfaz (E1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Cada vista es un <div class="vista" data-vista="NOMBRE"> de index.html y se abre con
// #/NOMBRE (así funciona igual en GitHub Pages, en un archivo local y en el WebView de la app,
// y el botón Atrás del navegador o de Android vuelve a la anterior). Las vistas de los bloques
// siguientes (proyectos, visor, edición…) solo tienen que añadir su <div> y, si necesitan
// preparar algo al abrirse, registrarse con alAbrir().

const TITULOS = { proyectos: 'proyectos', apilar: 'apilado', ajustes: 'ajustes' };
const POR_DEFECTO = 'apilar';
const alAbrirVista = new Map();

export function vistaActual() {
  const nombre = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return document.querySelector(`.vista[data-vista="${CSS.escape(nombre)}"]`) ? nombre : POR_DEFECTO;
}

/** Llama a fn() cada vez que se abre la vista NOMBRE. */
export function alAbrir(nombre, fn) { alAbrirVista.set(nombre, fn); }

export function ir(nombre) { location.hash = `#/${nombre}`; }

function mostrar() {
  const actual = vistaActual();
  for (const v of document.querySelectorAll('.vista')) v.hidden = v.dataset.vista !== actual;
  for (const a of document.querySelectorAll('.navegacion a')) {
    if (a.dataset.vista === actual) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.getElementById('titulo-vista').textContent = TITULOS[actual] ?? actual;
  document.title = `Siril · ${TITULOS[actual] ?? actual}`;
  document.documentElement.dataset.vista = actual;
  alAbrirVista.get(actual)?.();
}

export function iniciarVistas() {
  addEventListener('hashchange', () => { mostrar(); scrollTo(0, 0); });
  mostrar();
}
