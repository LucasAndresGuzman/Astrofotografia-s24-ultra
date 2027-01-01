// errores.js — explicar un fallo para quien usa la app (E15), sin DOM.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Siril escribe sus fallos en el registro, en inglés técnico («Not enough star pairs (3): Image
// 12 skipped», «No space left!»), y el navegador da los suyos («QuotaExceededError»). Aquí se
// reconocen los habituales y se dice qué pasó y qué hacer. Si no se reconoce ninguno, null:
// la vista enseña el mensaje y las últimas líneas del registro, como antes.

import { t } from './idioma.js';
import { anotarFallo } from './informe.js';

/**
 * Cada causa: expresiones que la delatan (en el mensaje del error o en el registro de Siril),
 * qué pasó y qué hacer. Van en orden: la primera que encaja gana (sin memoria, Siril también
 * puede dejar de encontrar estrellas o de escribir; sin espacio, también falla al abrir).
 */
export const CAUSAS = [
  {
    causa: 'disco',
    señales: [/Not enough free disk space/i, /No space left/i, /QuotaExceeded/i, /\bquota\b/i,
      /not enough space to save/i],
    que: t('No queda espacio en el disco del navegador.'),
    hacer: t('Borra los proyectos que ya no uses o activa «Borrar los intermedios» en Ajustes. ' +
      'Procesar a la mitad de resolución o en 16 bits también ocupa menos. En una ventana de ' +
      'incógnito el espacio es muy pequeño: usa una normal.'),
  },
  {
    causa: 'memoria',
    señales: [/not enough memory/i, /memory allocation (failed|error)/i, /out of memory/i,
      /Cannot allocate memory/i, /Could not allocate/i, /\bOOM\b/, /Array buffer allocation failed/i],
    que: t('El motor se quedó sin memoria.'),
    hacer: t('En Ajustes, baja el límite de memoria del motor, o procesa a la mitad de resolución ' +
      'o en 16 bits. Cierra otras pestañas y apps.'),
  },
  {
    causa: 'motor',
    señales: [/el motor se detuvo/i, /RuntimeError/, /\bAborted\(/, /memory access out of bounds/i,
      /error en el worker del motor/i, /unreachable/],
    que: t('El motor de Siril se detuvo de golpe.'),
    hacer: t('Recarga la página y vuelve a intentarlo. Si se repite, procesa a la mitad de ' +
      'resolución o baja el límite de memoria en Ajustes.'),
  },
  {
    causa: 'pocas-tomas',
    señales: [/Need at least 2 frames/i, /At least 2 images/i, /al menos 2 tomas/i, /at least 2 light frames/i],
    que: t('No hay bastantes tomas para apilar.'),
    hacer: t('Hacen falta al menos 2 tomas de luz que se puedan usar. Importa más.'),
  },
  {
    causa: 'estrellas',
    señales: [/No image was registered/i, /Could not find an image that aligns/i,
      /not enough stars/i, /no stars? (found|detected)/i, /Not enough star pairs/i,
      /Cannot perform star matching/i, /Could not align any image/i],
    que: t('Siril no encontró bastantes estrellas para alinear las tomas.'),
    hacer: t('Usa tomas con estrellas nítidas: más exposición, buen foco y sin nubes. Quita las ' +
      'movidas o con estelas. Con fotos pequeñas, procesa a resolución completa.'),
  },
  {
    causa: 'tamaños',
    señales: [/different sizes?/i, /not the same size/i, /must all have the same size/i,
      /same size and number of channels/i, /incompatible/i, /not consistent with sequence/i],
    que: t('Las tomas no tienen todas el mismo tamaño, o las de calibración no coinciden con las de luz.'),
    hacer: t('Comprueba que todas son de la misma cámara, con la misma resolución y orientación, y sin recortar. ' +
      'Quita las que no cuadren o pásalas a otro tipo.'),
  },
  {
    causa: 'formato',
    señales: [/file type not supported/i, /not found or not supported/i, /Filetype is not supported/i,
      /Format not supported/i, /is not supported by Siril/i, /Cannot open FITS file/i,
      /Error opening (image|file)/i],
    que: t('Siril no pudo leer alguna de las fotos.'),
    hacer: t('Usa FITS, DNG u otro RAW, TIFF, PNG o JPEG. Si la foto viene de otra app, ' +
      'expórtala otra vez; si está dañada, quítala del proyecto.'),
  },
];

/** Escribir en OPFS sin más pistas: casi siempre es falta de espacio. */
const ESCRITURA = /Error writing|I\/O error|write error|Error opening file|cannot create/i;

/**
 * @param {{mensaje?:string, registro?:{texto:string}[], almacenamiento?:string}} fallo
 * @returns {{causa:string, que:string, hacer:string}|null}
 */
export function explicarFallo({ mensaje = '', registro = [], almacenamiento = null } = {}) {
  const textos = [String(mensaje ?? ''), ...(registro ?? []).map((r) => String(r?.texto ?? r ?? ''))];
  for (const c of CAUSAS) {
    if (c.señales.some((s) => textos.some((t) => s.test(t)))) return { causa: c.causa, que: c.que, hacer: c.hacer };
  }
  if (almacenamiento === 'opfs' && textos.some((t) => ESCRITURA.test(t))) {
    const c = CAUSAS[0];
    return { causa: c.causa, que: t('No se pudo escribir en el disco del navegador; seguramente no queda espacio.'), hacer: c.hacer };
  }
  return null;
}

/** «Qué pasó. Qué hacer.» en una línea, o '' si no se reconoce. */
export function ayudaFallo(fallo) {
  const e = explicarFallo(fallo);
  return e ? `${e.que} ${e.hacer}` : '';
}

/**
 * Pinta un fallo en el aviso «<prefijo>-error» de una vista: título, la ayuda (la que traiga
 * el fallo o la que se deduzca de su título y su detalle) y el detalle de Siril.
 * @param {string} prefijo  procesar, editar, exportar…
 * @param {{titulo:string, detalle?:string, ayuda?:string}} fallo
 * @param {{almacenamiento?:string}} [opciones]  el del motor: en OPFS, no poder escribir es falta de espacio
 */
export function pintarFallo(prefijo, fallo, { almacenamiento = null, doc = globalThis.document } = {}) {
  const $ = (s) => doc.getElementById(`${prefijo}-error-${s}`);
  const ayuda = fallo.ayuda ?? ayudaFallo({ mensaje: fallo.titulo, almacenamiento,
    registro: String(fallo.detalle ?? '').split('\n').map((texto) => ({ texto })) });
  anotarFallo(prefijo, fallo.titulo, [ayuda, fallo.detalle].filter(Boolean).join('\n'));
  $('titulo').textContent = fallo.titulo;
  Object.assign($('ayuda'), { hidden: !ayuda, textContent: ayuda });
  $('detalle').textContent = fallo.detalle ?? '';
}
