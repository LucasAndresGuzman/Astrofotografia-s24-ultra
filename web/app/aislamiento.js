// aislamiento.js — asegura el aislamiento entre orígenes que necesitan los hilos (W12).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Si la página no está aislada (GitHub Pages no envía COOP/COEP), registra el service worker
// de la raíz del sitio (web/sw-aislamiento.js), que añade esas cabeceras, y recarga una vez.
// Si tras recargar sigue sin aislamiento, se rinde: el motor dirá por qué no arranca.

const CLAVE = 'siril-aislamiento-recarga';

/** @returns {Promise<void>} no vuelve nunca si recarga la página */
export async function asegurarAislamiento(urlSw = new URL('../sw-aislamiento.js', import.meta.url)) {
  if (globalThis.crossOriginIsolated) { sessionStorage.removeItem(CLAVE); return; }
  if (globalThis.SirilNativo || !('serviceWorker' in navigator)) return;  // app, o sin SW
  if (sessionStorage.getItem(CLAVE)) { sessionStorage.removeItem(CLAVE); return; }  // ya se probó
  try {
    await navigator.serviceWorker.register(urlSw, { scope: new URL('./', urlSw).pathname });
    await navigator.serviceWorker.ready;
  } catch (e) {
    console.warn(`no se pudo registrar el service worker de aislamiento: ${e.message}`);
    return;
  }
  sessionStorage.setItem(CLAVE, '1');
  location.reload();
  await new Promise(() => {});
}
