// vistas.js — navegación entre las vistas de la interfaz (E1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Cada vista es un <div class="vista" data-vista="NOMBRE"> de index.html y se abre con
// #/NOMBRE (así funciona igual en GitHub Pages, en un archivo local y en el WebView de la app,
// y el botón Atrás del navegador o de Android vuelve a la anterior). Las vistas de los bloques
// siguientes (proyectos, visor, edición…) solo tienen que añadir su <div> y, si necesitan
// preparar algo al abrirse, registrarse con alAbrir().
import { APP } from './nombre.js';
import { t } from './idioma.js';

const TITULOS = { proyectos: t('proyectos'), proyecto: t('proyecto'), procesar: t('procesado'), visor: t('visor'),
  editar: t('edición'), exportar: t('exportar'), astrometria: t('astrometría'), consola: t('consola'), apilar: t('apilado'), ajustes: t('ajustes'), acerca: t('acerca de') };
// vistas que cuelgan de otra: su pestaña de la barra se marca como la actual
const PADRE = { proyecto: 'proyectos', procesar: 'proyectos', visor: 'proyectos', editar: 'proyectos', exportar: 'proyectos', astrometria: 'proyectos', consola: 'proyectos', acerca: 'ajustes' };
// la app se abre en Proyectos: Apilar es una prueba rápida, sin calibrar ni editar (E18d)
const POR_DEFECTO = 'proyectos';
const alAbrirVista = new Map();

/** Lo que sigue al nombre en #/nombre/parametro (p. ej. el id en #/proyecto/p-123), o ''. */
export function parametroVista() {
  return decodeURIComponent(location.hash.replace(/^#\/?/, '').split('?')[0].split('/').slice(1).join('/'));
}

export function vistaActual() {
  const nombre = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return document.querySelector(`.vista[data-vista="${CSS.escape(nombre)}"]`) ? nombre : POR_DEFECTO;
}

/** Llama a fn() cada vez que se abre la vista NOMBRE. */
export function alAbrir(nombre, fn) { alAbrirVista.set(nombre, fn); }

export function ir(nombre, parametro) {
  location.hash = `#/${nombre}${parametro ? `/${encodeURIComponent(parametro)}` : ''}`;
}

function mostrar() {
  const actual = vistaActual();
  for (const v of document.querySelectorAll('.vista')) v.hidden = v.dataset.vista !== actual;
  for (const a of document.querySelectorAll('.navegacion a')) {
    if (a.dataset.vista === (PADRE[actual] ?? actual)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.getElementById('titulo-vista').textContent = TITULOS[actual] ?? actual;
  document.title = `${APP} · ${TITULOS[actual] ?? actual}`;
  document.documentElement.dataset.vista = actual;
  alAbrirVista.get(actual)?.();
}

export function iniciarVistas() {
  addEventListener('hashchange', () => { mostrar(); scrollTo(0, 0); });
  mostrar();
}
