// tema.js — tema oscuro y modo rojo nocturno (E1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// El tema es el atributo data-tema de <html> ('oscuro' o 'rojo'); app.css cambia todas sus
// variables de color con él. Se guarda en localStorage y un script en línea de index.html lo
// aplica antes de pintar. Se cambia desde Ajustes o con el botón de la luna de la cabecera.

const CLAVE = 'siril-tema';
const TEMAS = ['oscuro', 'rojo'];
const COLOR_BARRA = { oscuro: '#0b0e14', rojo: '#000000' };  // barra del sistema (Android)

export function temaActual() { return document.documentElement.dataset.tema === 'rojo' ? 'rojo' : 'oscuro'; }

export function ponerTema(tema) {
  if (!TEMAS.includes(tema)) tema = 'oscuro';
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLOR_BARRA[tema]);
  try { localStorage.setItem(CLAVE, tema); } catch { /* sin almacenamiento: solo esta visita */ }
  reflejar();
}

function reflejar() {
  const tema = temaActual();
  document.getElementById('modo-rojo')?.setAttribute('aria-pressed', String(tema === 'rojo'));
  for (const r of document.querySelectorAll('input[name="tema"]')) r.checked = r.value === tema;
}

export function iniciarTema() {
  ponerTema(temaActual());
  document.getElementById('modo-rojo')?.addEventListener('click',
    () => ponerTema(temaActual() === 'rojo' ? 'oscuro' : 'rojo'));
  for (const r of document.querySelectorAll('input[name="tema"]'))
    r.addEventListener('change', () => { if (r.checked) ponerTema(r.value); });
}
