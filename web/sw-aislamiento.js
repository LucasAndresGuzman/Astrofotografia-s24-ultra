// sw-aislamiento.js — service worker que aísla la página entre orígenes (bloque W12).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Los hilos de wasm necesitan SharedArrayBuffer, y el navegador solo lo da a páginas con
// Cross-Origin-Opener-Policy: same-origin y Cross-Origin-Embedder-Policy: require-corp.
// GitHub Pages no deja poner cabeceras, así que este service worker se las añade a las
// respuestas del propio sitio (página, workers, motor). Va en la raíz del sitio para que su
// alcance cubra app/ y motor/; lo registra web/app/aislamiento.js. Con un servidor que ya
// envía las cabeceras (tools/servidor-web.mjs) no se registra.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const CABECERAS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  // otros orígenes: tal cual (con require-corp tendrían que traer su propio CORP)
  if (new URL(pedido.url).origin !== self.location.origin) return;
  // fallo conocido de Chrome con las herramientas de desarrollo
  if (pedido.cache === 'only-if-cached' && pedido.mode !== 'same-origin') return;
  e.respondWith((async () => {
    const r = await fetch(pedido);
    // una navegación redirigida (p. ej. /app → /app/) tiene que llegar como redirección, o la
    // página se quedaría con la URL vieja y sus rutas relativas apuntarían mal
    if (r.redirected && pedido.mode === 'navigate') return Response.redirect(r.url, 302);
    if (r.type === 'opaque' || r.type === 'opaqueredirect' || r.status === 0) return r;
    const cabeceras = new Headers(r.headers);
    for (const [k, v] of Object.entries(CABECERAS)) cabeceras.set(k, v);
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: cabeceras });
  })());
});
