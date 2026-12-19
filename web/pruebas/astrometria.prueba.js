// astrometria.prueba.js — pruebas de la astrometría (G2): escala de la cámara, plan de Siril,
// lectura de la solución y del WCS. tools/test-proyectos.mjs las corre en Node y en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
import {
  escalaCamara, planResolver, pasoFinal, leerSolucion, leerWcs, pixelACielo, cieloAPixel,
  giroWcs, centroWcs, textoCoordenadas, CAMARAS,
} from '../app/astrometria.js';

function cerca(a, b, tol, que) {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${que}: ${a} ≠ ${b} (± ${tol})`);
}
function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}

/** Cabecera que escribió Siril al resolver la foto sintética de la cámara principal (G2). */
export const TARJETAS = [
  'SIMPLE=T', 'BITPIX=-32', 'NAXIS=2', 'NAXIS1=2000', 'NAXIS2=1500',
  "CTYPE1='RA---TAN-SIP'",
  "CTYPE2='DEC--TAN-SIP'",
  'CRPIX1=1000.5',
  'CRPIX2=750.5',
  'CRVAL1=84.000043554265',
  'CRVAL2=1.99997112618907',
  'CDELT1=-0.0448333633224907',
  'CDELT2=0.0448334571885275',
  'PC1_1=0.990268107639551',
  'PC1_2=0.139172824186271',
  'PC2_1=-0.13917664534423',
  'PC2_2=0.990267570604393',
  'A_ORDER=3',
  'A_0_0=0.',
  'A_1_0=0.',
  'A_0_1=0.',
  'A_2_0=5.38630981349406E-10',
  'A_1_1=3.6781893258677E-09',
  'A_0_2=6.59000272085984E-09',
  'A_3_0=-1.00831850414231E-09',
  'A_2_1=7.56599974224473E-12',
  'A_1_2=-9.84105163115458E-10',
  'A_0_3=-8.06779736068284E-12',
  'B_ORDER=3',
  'B_0_0=0.',
  'B_1_0=0.',
  'B_0_1=0.',
  'B_2_0=2.37869696497518E-09',
  'B_1_1=6.41500999297926E-09',
  'B_0_2=1.53774238539006E-08',
  'B_3_0=-2.00546097084898E-13',
  'B_2_1=-1.00053551016481E-09',
  'B_1_2=2.92713941524423E-11',
  'B_0_3=-9.84824759319381E-10',
  'AP_ORDER=3',
  'AP_0_0=6.39155215921249E-06',
  'AP_1_0=-2.21771955044581E-06',
  'AP_0_1=1.02537195043869E-08',
  'AP_2_0=-5.5334415304464E-10',
  'AP_1_1=-3.71419665992212E-09',
  'AP_0_2=-6.62291952727894E-09',
  'AP_3_0=1.01377561324629E-09',
  'AP_2_1=-7.63144082462639E-12',
  'AP_1_2=9.90486041359183E-10',
  'AP_0_3=8.07387116254515E-12',
  'BP_ORDER=3',
  'BP_0_0=1.115375274891E-05',
  'BP_1_0=3.17083275148471E-08',
  'BP_0_1=-1.82078706367772E-06',
  'BP_2_0=-2.4025761656797E-09',
  'BP_1_1=-6.44961121907075E-09',
  'BP_0_2=-1.54515634362983E-08',
  'BP_3_0=1.68567939934978E-13',
  'BP_2_1=1.00635296028251E-09',
  'BP_1_2=-2.9467721652203E-11',
  'BP_0_3=9.89587029174171E-10',
  "COMMENT texto / con barra",
];
export const cabecera = (tarjetas) => tarjetas.map((t) => {
  const [k, ...v] = t.split('=');
  return (k.startsWith('COMMENT') ? t : `${k.padEnd(8)}= ${v.join('=').padStart(20)}`).padEnd(80);
}).join('') + 'END'.padEnd(80);

/** Registros de Siril de verdad (siril-cli con el parche 0015). */
const RESUELTA = `log: Using 214 detected stars from image.
log: Up is +352.00 deg CounterclockWise wrt. N
log: Resolution:    161.400 arcsec/px
log: Focal length:   22.12 mm
log: Pixel size:     17.31 µm
log: Field of view:    89d 40m 0.55s x 67d 15m 0.42s
log: Image center: alpha: 05 36 0.010, delta: +01 59 59.896
log: Was 1.35 arcmin from initial value
log: Siril solve succeeded.`.split('\n');
const CON_AVISO = `Up is +12.00 deg CounterclockWise wrt. N
Resolution:     32.290 arcsec/px
Image center: alpha: 05 32 0.003, delta: -01 29 59.991
Plate solving warning: Siril solver could not find a final solution at the updated center, solution may be inaccurate`.split('\n');
const FALLIDA = ['Failed to prepare virtual environment: …',
  'Plate solving failed: Siril near solver could not find a solution over the search radius (2.0 deg)'];

export async function ejecutar() {
  const casos = [
    ['escala de la cámara por la focal equivalente', () => {
      // 4000 × 3000 a 23 mm: 43,27 mm de diagonal entre 5000 px → 8,65 µm, 77,6″/px
      const e = escalaCamara({ ancho: 4000, alto: 3000, focal35: 23 });
      cerca(e.pixel, 8.653, 0.001, 'píxel'); cerca(e.segundos, 77.60, 0.01, 'escala');
      cerca(e.campo[0], 86.2, 0.1, 'campo'); cerca(e.campo[1], 64.7, 0.1, 'campo');
      const t = escalaCamara({ ancho: 2000, alto: 1500, focal35: 111 });
      cerca(t.campo[0], 17.9, 0.1, 'tele 5×');
      let error = null;
      try { escalaCamara({ ancho: 2000, alto: 1500 }); } catch (e2) { error = e2; }
      if (!error) throw new Error('sin focal tenía que fallar');
      igual(CAMARAS.map((c) => c.focal35), [13, 23, 67, 111], 'cámaras');
    }],
    ['plan con campo pequeño: un paso', () => {
      const p = planResolver({ ruta: '/opfs/a b/foto.fit', ancho: 2000, alto: 1500, focal35: 115, ra: 87, dec: -2, salida: '/opfs/r' });
      igual(p.pasos.length, 1, 'pasos');
      igual(p.pasos[0].script.split('\n'), ['load "/opfs/a b/foto.fit"',
        'platesolve 87.0000,-2.0000 -focal=115.00 -pixelsize=17.307 -nocrop -radius=10.0', 'save /opfs/r'], 'script');
      const chico = planResolver({ ruta: 'f', ancho: 2000, alto: 1500, focal35: 600, ra: 10, dec: 20, radio: 3, salida: 's' });
      igual(chico.pasos[0].script.split('\n')[1], 'platesolve 10.0000,20.0000 -focal=600.00 -pixelsize=17.307 -radius=3.0', 'sin -nocrop');
    }],
    ['plan con campo ancho: recorte central y luego la foto entera', () => {
      const p = planResolver({ ruta: 'principal.fit', ancho: 2000, alto: 1500, focal35: 23, ra: 80, dec: 9, salida: 'res' });
      igual(p.pasos.length, 2, 'pasos');
      igual(p.pasos[0].recorte, { x: 710, y: 532, w: 580, h: 435 }, 'recorte');
      igual(p.pasos[0].script.split('\n'), ['load principal.fit', 'crop 710 532 580 435',
        'platesolve 80.0000,9.0000 -focal=23.00 -pixelsize=17.307 -nocrop -radius=10.0'], 'primer paso');
      const s = leerSolucion(RESUELTA);
      igual(pasoFinal(p, s).script.split('\n'), ['load principal.fit',
        'platesolve 84.0000,2.0000 -focal=23.00 -pixelsize=17.307 -nocrop -radius=2.0', 'save res'], 'segundo paso');
    }],
    ['solución leída del registro de Siril', () => {
      const s = leerSolucion(RESUELTA);
      cerca(s.ra, 84.0000417, 1e-6, 'ra'); cerca(s.dec, 1.9999711, 1e-6, 'dec');
      cerca(s.segundos, 161.4, 1e-9, 'escala'); cerca(s.giro, -8, 1e-9, 'giro'); igual(s.aviso, false, 'aviso');
      const a = leerSolucion(CON_AVISO);
      cerca(a.ra, 83.0000125, 1e-6, 'ra'); cerca(a.dec, -1.4999975, 1e-6, 'dec'); cerca(a.giro, 12, 1e-9, 'giro');
      igual(a.aviso, true, 'aviso');
      igual(leerSolucion(FALLIDA), { error: 'Siril near solver could not find a solution over the search radius (2.0 deg)' }, 'fallo');
      igual(leerSolucion(['Running command: platesolve']), { error: 'sin solución' }, 'nada');
    }],
    ['WCS de la cabecera FITS (TAN con SIP)', () => {
      const w = leerWcs(cabecera(TARJETAS));
      igual(w.crpix, [1000.5, 750.5], 'crpix');
      igual([w.a.length, w.b.length, w.ap.length, w.bp.length], [7, 7, 10, 10], 'SIP sin ceros');
      cerca(w.cd[0][0], -0.0448333633224907 * 0.990268107639551, 1e-15, 'CD (CDELT × PC)');
      // el centro y el giro coinciden con lo que dijo Siril
      const [ra, dec] = centroWcs(w, 2000, 1500);
      cerca(ra, 84.0, 0.002, 'ra del centro'); cerca(dec, 2.0, 0.002, 'dec del centro');
      cerca(giroWcs(w), -8, 0.01, 'giro');
      // ida y vuelta, también en las esquinas (45° del centro: ahí pesa la distorsión)
      for (const [x, y] of [[1, 1], [2000, 1], [1000, 750], [1500, 1400], [2000, 1500]]) {
        const [r, d] = pixelACielo(w, x, y);
        const [x2, y2] = cieloAPixel(w, r, d);
        cerca(x2, x, 0.05, `x de (${x}, ${y})`); cerca(y2, y, 0.05, `y de (${x}, ${y})`);
      }
      igual(cieloAPixel(w, 264, -2), null, 'detrás del plano tangente');
      igual(leerWcs(cabecera(['SIMPLE=T', 'NAXIS=0'])), null, 'sin WCS');
    }],
    ['WCS con matriz CD y sin SIP', () => {
      const w = leerWcs(cabecera(["CTYPE1='RA---TAN'", "CTYPE2='DEC--TAN'", 'CRPIX1=51', 'CRPIX2=51',
        'CRVAL1=359.9', 'CRVAL2=89.5', 'CD1_1=-0.01', 'CD1_2=0', 'CD2_1=0', 'CD2_2=0.01']));
      igual(w.a, null, 'sin SIP');
      const [ra, dec] = pixelACielo(w, 51, 51);
      cerca(ra, 359.9, 1e-9, 'ra'); cerca(dec, 89.5, 1e-9, 'dec');
      const [r2, d2] = pixelACielo(w, 1, 51);   // al este del polo, el RA da la vuelta
      if (!(r2 >= 0 && r2 < 360)) throw new Error(`ra fuera de rango: ${r2}`);
      const [x, y] = cieloAPixel(w, r2, d2);
      cerca(x, 1, 1e-6, 'x'); cerca(y, 51, 1e-6, 'y');
      cerca(giroWcs(w), 0, 1e-9, 'giro');
    }],
    ['coordenadas en texto', () => {
      igual(textoCoordenadas(84.0000417, 1.9999711), '05h 36m 00s · +2° 00′ 00″', 'Orión');
      igual(textoCoordenadas(-15, -0.5), '23h 00m 00s · −0° 30′ 00″', 'negativo');
      igual(textoCoordenadas(359.9999, 10), '00h 00m 00s · +10° 00′ 00″', 'vuelta');
    }],
  ];
  const r = [];
  for (const [nombre, f] of casos) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
