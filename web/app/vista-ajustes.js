// vista-ajustes.js — tarjeta «Procesado» de la vista de ajustes (E13): hilos, memoria para
// apilar, resolución, 16/32 bits y borrar los intermedios. Se guardan al cambiarlos y se
// aplican en el próximo procesado (vista-procesar.js los pasa al generador del script).
// iniciarAjustes() devuelve la función que app.js llama al abrir la vista.
// SPDX-License-Identifier: GPL-3.0-or-later
import { AJUSTES_DEFECTO, MEMORIA, guardarAjustes, leerAjustes, resumirAjustes, pintarResumen, limiteEfectivo,
  describirLimite, alCambiarAjustes } from './ajustes.js';
import { vistaActual } from './vistas.js';
import { t, idiomaElegido, guardarIdioma } from './idioma.js';
import { motorActual, alCambiar } from './motor-compartido.js';

export function iniciarAjustes() {
  const $ = (x) => document.getElementById(x);
  let a = leerAjustes();

  const maximos = () => motorActual()?.hilosMaximos ?? null;

  function pintar() {
    const max = maximos();
    const hilos = $('ajustes-hilos');
    hilos.max = String(max ?? 16);
    hilos.disabled = !max;
    hilos.value = String(a.hilos === null ? hilos.max : Math.min(a.hilos, Number(hilos.max)));
    const h = Number(hilos.value);
    $('ajustes-hilos-valor').textContent = !max ? '—' : a.hilos === null || h >= max ? t('todos ({n})', { n: max }) : String(h);
    const mem = $('ajustes-memoria');
    Object.assign(mem, { min: String(MEMORIA.min), max: String(MEMORIA.max), step: String(MEMORIA.paso) });
    mem.value = String(a.memoria);
    $('ajustes-memoria-valor').textContent = `${Math.round(a.memoria * 100)} %`;
    for (const b of document.querySelectorAll('#ajustes-procesado button[data-ajuste]'))
      b.setAttribute('aria-pressed', String(String(a[b.dataset.ajuste]) === b.dataset.valor));
    $('ajustes-borrar').checked = a.borrarIntermedios;
    $('ajustes-limite-texto').textContent = t('Ahora: {limite}.', { limite: describirLimite(limiteEfectivo(a)) });
    pintarResumen($('ajustes-resumen'), t('Próximo procesado: {ajustes}.', { ajustes: resumirAjustes(a, max) }));
    $('ajustes-defecto').disabled = JSON.stringify(a) === JSON.stringify(AJUSTES_DEFECTO);
  }

  function cambiar(parcial) {
    a = guardarAjustes({ ...a, ...parcial });
    pintar();
  }

  $('ajustes-hilos').addEventListener('input', (e) => {
    const h = Number(e.target.value);
    cambiar({ hilos: h >= (maximos() ?? Infinity) ? null : h });
  });
  $('ajustes-memoria').addEventListener('input', (e) => cambiar({ memoria: Number(e.target.value) }));
  $('ajustes-procesado').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ajuste]');
    if (b) cambiar({ [b.dataset.ajuste]: b.dataset.valor === 'null' ? null : Number(b.dataset.valor) });
  });
  $('ajustes-borrar').addEventListener('change', (e) => cambiar({ borrarIntermedios: e.target.checked }));
  $('ajustes-defecto').addEventListener('click', () => cambiar(AJUSTES_DEFECTO));

  // Idioma (E15): se guarda y se recarga; los textos que los módulos preparan al cargarse
  // salen ya en el idioma nuevo
  const elegido = idiomaElegido() ?? 'auto';
  for (const r of document.querySelectorAll('input[name="idioma"]')) {
    r.checked = r.value === elegido;
    r.addEventListener('change', () => {
      guardarIdioma(r.value === 'auto' ? null : r.value);
      location.reload();
    });
  }
  alCambiar(() => { if (vistaActual() === 'ajustes') pintar(); });
  // los hilos también los cambia la tarjeta «Velocidad» (H5b)
  alCambiarAjustes((o) => { a = o; pintar(); });
  pintar();
  // app.js la llama al abrir la vista (junto con los datos del motor)
  return () => { a = leerAjustes(); pintar(); };
}
