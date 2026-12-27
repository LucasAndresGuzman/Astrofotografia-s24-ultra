// informe.js — datos para contar un fallo de la beta (E16).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// «Copiar datos para un informe» (Ajustes → Motor) copia en el portapapeles un texto corto con
// lo que hace falta para reproducir un fallo: la versión de la página (el commit que pone
// tools/montar-web.sh en el sitio publicado) y de Siril, el navegador, la pantalla, la RAM, el disco del navegador, los ajustes,
// la última medida de velocidad (H5b) y el último fallo que vio la persona (lo anotan pintarFallo, los avisos y los errores de
// JavaScript sin capturar). Sin nombres de proyectos ni de fotos: Siril los escribe en su
// registro y sinNombres() los quita.
// textoInforme() no usa el DOM, para probarlo en Node.
import { leerAjustes, resumirAjustes, describirLimite, limiteEfectivo } from './ajustes.js';
import { APP } from './nombre.js';
import { idioma } from './idioma.js';
import { leerMedida, textoMedida } from './velocidad.js';
import { EXTENSIONES } from './proyectos.js';

let ultimo = null;

/** Anota el último fallo que vio la persona: dónde, el título y unas líneas del detalle. */
export function anotarFallo(donde, titulo, detalle = '', cuando = new Date()) {
  const lineas = String(detalle ?? '').split('\n').map((l) => l.trimEnd()).filter(Boolean);
  ultimo = { donde, titulo: String(titulo ?? '').trim(), detalle: lineas.slice(-12).join('\n'), cuando };
}
export const ultimoFallo = () => ultimo;

/** Los errores de JavaScript sin capturar también cuentan como último fallo. */
export function escucharFallos(ventana = globalThis) {
  ventana.addEventListener?.('error', (e) => anotarFallo('página', e.message, e.error?.stack));
  ventana.addEventListener?.('unhandledrejection', (e) => anotarFallo('página', e.reason?.message ?? String(e.reason), e.reason?.stack));
}

// Los archivos que crean Siril y la app: su nombre no dice nada de la persona y sirve para el fallo.
const PROPIOS = /^(?:[a-z]{1,4}_)*(?:light|dark|flat|bias)(?:_\d{5}|_stacked)?\.\w+$|^(?:resultado|editado|exportar|previa)[\w-]*\.\w+$/;
const EXT = EXTENSIONES.source.replace(/\$$/, '(?![\\p{L}\\p{N}])');
// Una foto llega hasta su extensión y empieza tras «/», comillas, «: » o el principio de la línea
// (los nombres llevan espacios): ante la duda se quita de más.
const NOMBRE = new RegExp(String.raw`(^|[/\\"«‹\n]|: |(?<=\.\w{2,5}), )((?:(?:file|image|Error opening image|Could not open(?: file)?|Converting) )?)((?:(?!: )[^/\\"«»‹›\n])*?${EXT})`, 'giu');

/** El texto sin los nombres de las fotos: «Reading JPG: file Casa.jpg» → «Reading JPG: file ‹foto›.jpg». */
export function sinNombres(texto) {
  return String(texto ?? '').replace(NOMBRE, (todo, antes, verbo, nombre) =>
    (PROPIOS.test(nombre) ? todo : `${antes}${verbo}‹foto›.${nombre.split('.').pop()}`));
}

const MB = (b) => `${Math.round(b / 2 ** 20)} MB`;
const hora = (d) => d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

/** El texto del informe, de los datos ya reunidos. */
export function textoInforme(d) {
  const l = [
    `${APP} · informe`,
    `Página: ${d.pagina ?? 'sin versión (no es el sitio publicado)'}`,
    `Siril: ${d.siril ?? '—'} · motor: ${d.motor ?? 'sin arrancar'} · archivos: ${d.almacenamiento ?? '—'}`,
    `Navegador: ${d.navegador ?? '—'}`,
    `Pantalla: ${d.pantalla ?? '—'} · idioma: ${d.idioma ?? '—'}`,
    `RAM: ${d.ram ? `${d.ram} GB` : 'el navegador no la dice'} · núcleos: ${d.nucleos ?? '—'}`,
    `Disco del navegador: ${d.disco ?? '—'}`,
    `Ajustes: ${d.ajustes ?? '—'}`,
    ...(d.velocidad ? [`Velocidad: ${d.velocidad}`] : []),
    `Vista: ${d.vista ?? '—'}`,
  ];
  if (!d.fallo) l.push('Último fallo: ninguno');
  else {
    l.push(`Último fallo (${d.fallo.donde}, ${hora(d.fallo.cuando)}): ${sinNombres(d.fallo.titulo)}`);
    if (d.fallo.detalle) l.push(...sinNombres(d.fallo.detalle).split('\n').map((x) => `  ${x}`));
  }
  return l.join('\n');
}

/** Reúne los datos en la página. */
export async function reunirInforme({ motor = null, doc = globalThis.document } = {}) {
  const nav = globalThis.navigator ?? {};
  const pagina = doc?.querySelector('meta[name="version-web"]')?.content ?? null;
  let disco = null;
  try {
    const e = await nav.storage.estimate();
    disco = `${MB(e.usage)} usados de ${MB(e.quota)}`;
  } catch { /* sin estimación */ }
  const a = leerAjustes();
  const medida = leerMedida(motor?.hilosMaximos ?? null);
  // la vista, sin el identificador del proyecto
  const vista = (globalThis.location?.hash || '#/').split('/').slice(0, 2).join('/');
  return {
    pagina,
    siril: motor?.version?.replace(/^unreleased /, ''),
    motor: motor ? motor.tipo ?? (globalThis.SirilNativo ? 'nativo (app)' : 'WebAssembly') : null,
    almacenamiento: motor?.almacenamiento,
    navegador: nav.userAgent,
    pantalla: globalThis.innerWidth ? `${innerWidth}×${innerHeight} a ×${globalThis.devicePixelRatio ?? 1}` : null,
    idioma: `${idioma()} (navegador: ${(nav.languages ?? []).join(', ')})`,
    ram: nav.deviceMemory,
    nucleos: nav.hardwareConcurrency,
    disco,
    ajustes: `${resumirAjustes(a, motor?.hilosMaximos ?? null)} · límite ${describirLimite(limiteEfectivo(a))}`,
    velocidad: medida ? textoMedida(medida) : null,
    vista,
    fallo: ultimo,
  };
}
