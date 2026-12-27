// informe.prueba.js — pruebas del texto de «Copiar datos para un informe» (E16).
// tools/test-proyectos.mjs las corre en Node y en Chromium. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { anotarFallo, ultimoFallo, textoInforme, reunirInforme, sinNombres } from '../app/informe.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

const DATOS = {
  pagina: 'b57dbbb', siril: '1.5.0-f33c0b2', motor: 'WebAssembly', almacenamiento: 'opfs',
  navegador: 'Mozilla/5.0 (Linux; Android 14; SM-S928B) Chrome/131', pantalla: '412×915 a ×3.5', idioma: 'es (navegador: es-ES)',
  ram: 8, nucleos: 8, disco: '506 MB usados de 120000 MB', ajustes: '8 hilos · 90 % de memoria', vista: '#/procesar',
};

const casos = {
  'el texto, sin fallos y sin datos'() {
    const t = textoInforme({ ...DATOS, fallo: null }).split('\n');
    igual([t.length, t[0], t[1], t[5], t.at(-1)], [10, 'ASTRO · informe', 'Página: b57dbbb', 'RAM: 8 GB · núcleos: 8', 'Último fallo: ninguno'], 'con datos');
    const v = textoInforme({}).split('\n');
    igual([v[1], v[2], v[5]], ['Página: sin versión (no es el sitio publicado)', 'Siril: — · motor: sin arrancar · archivos: —',
      'RAM: el navegador no la dice · núcleos: —'], 'sin datos');
  },

  'el último fallo: título y las últimas 12 líneas del detalle'() {
    const detalle = Array.from({ length: 20 }, (_, i) => `línea ${i + 1}   `).join('\n') + '\n\n';
    anotarFallo('procesar', ' Falló el paso «Alinear». ', detalle, new Date('2026-12-18T01:02:03Z'));
    const f = ultimoFallo();
    igual([f.donde, f.titulo, f.detalle.split('\n').length, f.detalle.split('\n')[0]], ['procesar', 'Falló el paso «Alinear».', 12, 'línea 9'], 'anotado');
    const t = textoInforme({ ...DATOS, fallo: f }).split('\n');
    igual([t[9], t[10], t.length], ['Último fallo (procesar, 2026-12-18 01:02:03 UTC): Falló el paso «Alinear».', '  línea 9', 22], 'en el texto');
    anotarFallo('exportar', 'Otro');
    igual([ultimoFallo().titulo, ultimoFallo().detalle], ['Otro', ''], 'el siguiente lo sustituye');
  },

  'sin los nombres de las fotos, que Siril escribe en su registro (I3)'() {
    const casos = [
      ['Reading JPG: file Casa de Ana 2.jpg, 3 layer(s), 2000x1500 pixels', 'Reading JPG: file ‹foto›.jpg, 3 layer(s), 2000x1500 pixels'],
      ['log: Reading FITS: file my file no.x 3.FIT, 1 layer(s)', 'log: Reading FITS: file ‹foto›.FIT, 1 layer(s)'],
      ['Error opening image Ana\'s luna.v2.dng: file not found', 'Error opening image ‹foto›.dng: file not found'],
      ['No se pudo leer «Año Nuevo.jpeg» ni /opfs/proyectos/x/lights/Ñandú 1.CR3', 'No se pudo leer «‹foto›.jpeg» ni /opfs/proyectos/x/lights/‹foto›.CR3'],
      ['a.jpg, b c.jpg', '‹foto›.jpg, ‹foto›.jpg'],
      // lo que crean Siril y la app se queda
      ['Saving FITS: file ../process/r_pp_light_00001.fit, 3 layer(s)', 'Saving FITS: file ../process/r_pp_light_00001.fit, 3 layer(s)'],
      ['Reading FITS: file resultado.fit y masters/dark_stacked.fit', 'Reading FITS: file resultado.fit y masters/dark_stacked.fit'],
      ['Falló el paso «Alinear por estrellas»: 3 hilos, 4.5 px', 'Falló el paso «Alinear por estrellas»: 3 hilos, 4.5 px'],
    ];
    for (const [a, b] of casos) igual(sinNombres(a), b, a);
    const f = { donde: 'procesar', titulo: 'No se pudo leer Boda.jpg', detalle: 'uno\nReading JPG: file Boda 2.jpg, x', cuando: new Date(0) };
    const t = textoInforme({ ...DATOS, fallo: f });
    igual([/Boda/.test(t), t.split('\n').slice(-2)], [false, ['  uno', '  Reading JPG: file ‹foto›.jpg, x']], 'en el informe');
  },

  async 'reunir los datos: versión de la página y vista sin el proyecto'() {
    const doc = { querySelector: (s) => (s === 'meta[name="version-web"]' ? { content: 'abc1234' } : null) };
    const d = await reunirInforme({ motor: { version: 'unreleased 1.5.0', tipo: 'simulado', almacenamiento: 'opfs' }, doc });
    igual([d.pagina, d.siril, d.motor, d.almacenamiento, d.fallo.titulo], ['abc1234', '1.5.0', 'simulado', 'opfs', 'Otro'], 'datos');
    if (globalThis.location) igual(d.vista.split('/').length <= 2, true, 'vista sin el identificador');
    const sin = await reunirInforme({ doc: null });
    igual([sin.pagina, sin.motor], [null, null], 'sin motor ni versión');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
