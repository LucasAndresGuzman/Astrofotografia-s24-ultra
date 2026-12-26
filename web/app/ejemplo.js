// ejemplo.js — tomas de ejemplo para probar la página sin fotos propias (bloque W12).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// La alineación de Siril necesita estrellas, así que para probar en el móvil sin fotos del
// cielo la página genera las 20 tomas sintéticas de la prueba de referencia (A4/W8):
// native/runtime/generar-tomas.c compilado para la web (../ejemplo/generar-tomas.js) con la
// escena de tools/testdata.py (../ejemplo/escena.txt). Son 230 MB de FITS de 1200×800.

import { t } from './idioma.js';

const BASE = new URL('../ejemplo/', import.meta.url);

/** La misma escena con solo las n primeras tomas (formato, en generar-tomas.c). */
export function recortarEscena(escena, n) {
  const l = escena.trim().split('\n');
  let i = 1;                                                  // tras «ancho alto sigma semilla»
  for (let k = 0; k < 2; k++) i += 1 + Number(l[i]);          // estrellas y píxeles calientes
  const tomas = l.slice(i + 1, i + 1 + Math.min(n, Number(l[i])));
  return [...l.slice(0, i), tomas.length, ...tomas].join('\n') + '\n';
}

/**
 * @param {(fraccion:number, texto:string)=>void} [alProgreso]
 * @param {number} [cuantas] solo las primeras (H5b); por defecto, las 20 de la escena
 * @returns {Promise<File[]>} light_001.fits … light_020.fits
 */
export async function tomasDeEjemplo(alProgreso = () => {}, cuantas = null) {
  alProgreso(-1, t('Preparando el generador de tomas'));
  const [{ default: crear }, escena] = await Promise.all([
    import(new URL('generar-tomas.js', BASE).href),
    fetch(new URL('escena.txt', BASE)).then((r) => {
      if (!r.ok) throw new Error(`escena.txt: HTTP ${r.status}`);
      return r.text();
    }),
  ]);
  const salida = [];
  const m = await crear({ noInitialRun: true, print: (t) => salida.push(t), printErr: (t) => salida.push(t) });
  m.FS.writeFile('/escena.txt', cuantas ? recortarEscena(escena, cuantas) : escena);
  m.FS.mkdir('/tomas');
  alProgreso(-1, t('Generando las tomas de ejemplo'));
  // deja pintar el aviso antes de bloquear el hilo unos segundos
  await new Promise((r) => setTimeout(r, 50));
  const rc = m.callMain(['/escena.txt', '/tomas']);
  if (rc) throw new Error(`generar-tomas terminó con ${rc}: ${salida.slice(-3).join(' ')}`);
  const nombres = m.FS.readdir('/tomas').filter((n) => n.endsWith('.fits')).sort();
  return nombres.map((n) => {
    const f = new File([m.FS.readFile(`/tomas/${n}`)], n, { type: 'image/fits' });
    m.FS.unlink(`/tomas/${n}`);
    return f;
  });
}
