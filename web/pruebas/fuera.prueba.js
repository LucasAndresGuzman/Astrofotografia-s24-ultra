// fuera.prueba.js — qué fotos no entraron en el apilado (E18b, fuera.js). Los textos son de
// siril-cli: 8 tomas, la 3 sin estrellas (nubes) y la 6 movida. ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { leerSecuencia, leerConversion, fotosFuera } from '../app/fuera.js';

const SEQ = `#Siril sequence file. Contains list of images, selection, registration data and statistics
#S 'sequence_name' start_index nb_images nb_selected fixed_len reference_image version variable_size fz_flag drizzle
S 'light_' 1 8 7 5 0 8 0 0 0
L 1
I 1 1
I 2 1
I 3 0
I 4 1
I 5 1
I 6 1
I 7 1
I 8 1
R0 3.02022 3.02022 0.96221 0 0.0273524 48 H 1 0 0 0 1 0 0 0 1 P 0 0
R0 3.02588 3.02588 0.976678 0 0.0274803 49 H 0.997338 -0.001 0 0 1 0 0 0 1 P 0 0
R0 0 0 0 0 0 0 H 0 0 0 0 0 0 0 0 0 P 0 0
R0 3.07187 3.19986 0.958821 0 0.0274035 50 H 0.997577 0 0 0 1 0 0 0 1 P 0 0
R0 3.02321 3.14918 0.97688 0 0.0275585 49 H 0.997039 0 0 0 1 0 0 0 1 P 0 0
R0 4.14636 5.35572 0.727196 0 0.0271199 43 H 0.997609 0 0 0 1 0 0 0 1 P 0 0
R0 3.04446 3.17131 0.968422 0 0.0275013 50 H 0.998394 0 0 0 1 0 0 0 1 P 0 0
R0 3.05844 3.05844 0.96476 0 0.0274509 50 H 0.997093 0 0 0 1 0 0 0 1 P 0 0
M0-0 38400 38400 0.0133 0.0105
`;
const CONV = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `'/opfs/proyectos/a/lights/l'été ${n} (1).dng' -> '../process/light_0000${n}.fit'`).join('\n') + '\n';
const foto = (n) => `l'été ${n} (1).dng`;

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

const casos = {
  'la secuencia: número, si se alineó y wFWHM'() {
    const t = leerSecuencia(SEQ);
    igual([t.length, t[2], t[5]], [8, { n: 3, usada: false, wfwhm: null }, { n: 6, usada: true, wfwhm: 5.35572 }], 'tomas');
  },
  'la conversión: el nombre de la foto, con espacios y apóstrofos'() {
    igual([leerConversion(CONV).size, leerConversion(CONV).get(6)], [8, foto(6)], 'nombres');
  },
  'todas las alineadas: solo falta la que no se pudo alinear'() {
    igual(fotosFuera(SEQ, CONV, 7), { sinAlinear: [foto(3)], peores: [] }, 'fuera');
  },
  'el 75 %: las dos peores, de peor a mejor (como siril-cli)'() {
    igual(fotosFuera(SEQ, CONV, 5), { sinAlinear: [foto(3)], peores: [foto(6), foto(4)] }, 'fuera');
  },
  'en color las medidas son de la capa verde'() {
    igual(fotosFuera(SEQ.replace('L 1', 'L 3').replace(/^R0/gm, 'R1'), CONV, 6).peores, [foto(6)], 'peores');
  },
  'sin datos no se inventa nada'() {
    igual(fotosFuera(SEQ, '', 6), { sinAlinear: ['#3'], peores: ['#6'] }, 'sin conversión');
    igual(fotosFuera(SEQ, CONV), { sinAlinear: [foto(3)], peores: [] }, 'sin saber cuántas se apilaron');
    igual(fotosFuera(SEQ.replace(/^R0.*\n/gm, ''), CONV, 5).peores, [], 'sin medidas');
    igual(fotosFuera('', '', 5), { sinAlinear: [], peores: [] }, 'archivos vacíos');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, f] of Object.entries(casos)) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
