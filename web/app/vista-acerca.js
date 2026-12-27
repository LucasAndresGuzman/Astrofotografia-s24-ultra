// vista-acerca.js — pantalla «Acerca de» (#/acerca, I2): versión, créditos y licencias de todo
// lo que lleva la app. La lista sale de licencias.js y los textos de licencias/<id>.txt, que
// se piden al desplegar cada una (los dos los genera tools/licencias.py).
// SPDX-License-Identifier: GPL-3.0-or-later
import { t, idioma } from './idioma.js';
import { alAbrir, vistaActual } from './vistas.js';
import { LICENCIAS } from './licencias.js';

const REPO = 'https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra';

const crear = (etiqueta, props = {}, ...hijos) => {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos);
  return e;
};

function fila([, id, nombre, version, licencia, web, es, en]) {
  const pre = crear('pre', { tabIndex: 0, hidden: true, translate: false });
  pre.setAttribute('aria-label', nombre);
  const aviso = crear('p', { className: 'nota', hidden: true });
  aviso.setAttribute('role', 'status');
  const d = crear('details', { className: 'licencia' },
    crear('summary', {},
      crear('span', { translate: false, textContent: version ? `${nombre} ${version}` : nombre }),
      crear('span', { className: 'detalle', textContent: `${idioma() === 'en' ? en : es} · ${licencia}` })),
    crear('a', { href: web, target: '_blank', rel: 'noopener', textContent: t('Página web') }), aviso, pre);
  d.dataset.id = id;
  let pidiendo = false;
  d.addEventListener('toggle', async () => {
    if (!d.open || pidiendo || !pre.hidden) return;
    pidiendo = true;
    aviso.textContent = t('Cargando…');
    aviso.hidden = false;
    try {
      const r = await fetch(new URL(`./licencias/${id}.txt`, import.meta.url));
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      pre.textContent = await r.text();
      pre.hidden = false;
      aviso.hidden = true;
    } catch {
      aviso.textContent = t('No se pudo cargar el texto. Comprueba la conexión y vuelve a desplegarlo.');
    } finally {
      pidiendo = false;
    }
  });
  return d;
}

export function iniciarAcerca() {
  const $ = (x) => document.getElementById(x);
  const GRUPOS = { siril: t('Siril y lo que incluye'), bibliotecas: t('Bibliotecas'), entorno: t('Para funcionar en el navegador'), datos: t('Datos') };
  // en el sitio publicado, los enlaces van al código exacto de esta versión
  const commit = document.querySelector('meta[name="version-web"]')?.content;
  if (/^[0-9a-f]{7,40}$/.test(commit ?? '')) {
    $('acerca-codigo').href = `${REPO}/tree/${commit}`;
    $('acerca-cambios').href = `${REPO}/tree/${commit}/native/patches`;
  }
  const siril = LICENCIAS.find((l) => l[1] === 'siril');
  $('acerca-version').textContent = `${commit ? `web ${commit} · ` : ''}Siril ${siril[3]}`;
  const abrir = () => {
    if ($('acerca-lista').childElementCount) return;
    for (const [grupo, titulo] of Object.entries(GRUPOS)) {
      $('acerca-lista').append(crear('h3', { textContent: titulo }), ...LICENCIAS.filter((l) => l[0] === grupo).map(fila));
    }
  };
  alAbrir('acerca', abrir);
  if (vistaActual() === 'acerca') abrir();   // se entró directamente por su dirección
}
