// mascara.prueba.js — pruebas de web/app/mascara.js (H3b), en Node y en el navegador.
// SPDX-License-Identifier: GPL-3.0-or-later
import { aTexto, rasterizar, suavizar, fitsMascara, parteCubierta, trazosValidos, hayPintado, radioPresion, MAX_TRAZOS } from '../app/mascara.js';

function igual(a, b, texto) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${texto}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}
function cerca(a, b, tol, texto) {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${texto}: ${a} no está a menos de ${tol} de ${b}`);
}
const trazo = (r, ...p) => ({ r, p: p.map((q) => aTexto(...q)).join(' ') });

export const casos = {
  'un toque es un círculo, en su sitio y de su tamaño'() {
    const m = rasterizar([trazo(0.1, [0.25, 0.75])], 200, 100);   // centro (50, 75), radio 20
    igual([m[75 * 200 + 50], m[75 * 200 + 68], m[75 * 200 + 71], m[25 * 200 + 50]], [255, 255, 0, 0], 'centro, dentro, fuera y del otro lado');
    cerca(parteCubierta(m) * 200 * 100, Math.PI * 20 * 20, 15, 'área');
  },
  'un trazo une sus puntos, y la presión cambia el ancho'() {
    const m = rasterizar([trazo(0.05, [0.2, 0.5], [0.8, 0.5])], 200, 100);
    cerca(parteCubierta(m) * 20000, 120 * 20 + Math.PI * 100, 15, 'área de la cápsula');
    const ancho = (x, t) => { let n = 0; for (let y = 0; y < 100; y++) n += t[y * 200 + x] / 255; return n; };
    const p = rasterizar([trazo(0.05, [0.2, 0.5, 0.5], [0.8, 0.5, 1.5])], 200, 100);
    cerca(ancho(60, p), 13.3, 1.5, 'fino al empezar');
    cerca(ancho(140, p), 26.7, 1.5, 'grueso al final');
    igual([radioPresion('pen', 0.5), radioPresion('pen', 1), radioPresion('touch', 1), radioPresion('pen', 0)], [1, 1.5, 1, 1], 'solo el lápiz mide la presión');
  },
  'la goma borra, y el orden cuenta'() {
    const pinta = trazo(0.1, [0.5, 0.5]), borra = { ...trazo(0.05, [0.5, 0.5]), b: true };
    igual(rasterizar([pinta, borra], 100, 100)[50 * 100 + 50], 0, 'borrado');
    igual(rasterizar([borra, pinta], 100, 100)[50 * 100 + 50], 255, 'pintado encima');
    igual([hayPintado([borra]), hayPintado([borra, pinta]), hayPintado([]), hayPintado(undefined)], [false, true, false, false], 'hay pintado');
  },
  'el borde suave reparte sin perder, también junto al borde de la foto'() {
    const m = rasterizar([trazo(0.1, [0.5, 0.5])], 200, 200);
    igual(suavizar(m, 200, 200, 0) === m, true, 'sin borde, la misma');
    const s = suavizar(m, 200, 200, 0.5);                 // sigma: 4 px
    cerca(parteCubierta(s), parteCubierta(m), 1e-3, 'misma cantidad');
    cerca(s[100 * 200 + 120], 104, 6, 'casi a la mitad en el borde (medio píxel fuera, y es curvo)');
    igual([s[100 * 200 + 100], s[0]], [255, 0], 'centro y lejos');
    const llena = new Uint8Array(60 * 40).fill(255);
    igual(suavizar(llena, 60, 40, 1).every((v) => v === 255), true, 'todo pintado sigue todo pintado');
  },
  'el FITS: 8 bits, del tamaño pedido y con la fila 0 abajo'() {
    const m = new Uint8Array(12).fill(0);
    m[0] = 255;                                            // 4×3, arriba a la izquierda
    const f = fitsMascara(m, 4, 3, 4, 3);
    igual(f.length, 5760, 'dos bloques');
    const cab = new TextDecoder().decode(f.subarray(0, 2880));
    igual([cab.slice(0, 30), /BITPIX  = +8 /.test(cab), /NAXIS1  = +4 /.test(cab), /NAXIS2  = +3 /.test(cab)], ['SIMPLE  =                    T', true, true, true], 'cabecera');
    igual([...f.subarray(2880, 2892)], [0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0], 'la de arriba va al final');
    const g = rasterizar([trazo(0.1, [0.3, 0.2])], 100, 60);
    const G = fitsMascara(g, 100, 60, 403, 241);           // la foto entera, 4 veces mayor
    let suma = 0, sx = 0, sy = 0;
    for (let y = 0; y < 241; y++) for (let x = 0; x < 403; x++) { const v = G[2880 + (240 - y) * 403 + x]; suma += v; sx += v * (x + 0.5); sy += v * (y + 0.5); }
    cerca(sx / suma / 403, 0.3, 1e-3, 'centro x');
    cerca(sy / suma / 241, 0.2, 1e-3, 'centro y');
    cerca(suma / 255 / (403 * 241), parteCubierta(g), 1e-3, 'misma parte de la foto');
  },
  'lo guardado, limpio'() {
    const bueno = { r: 0.04, b: true, p: '5000,-20,100 5100,10020,93' };
    igual(trazosValidos([bueno]), [bueno], 'vale');
    igual(trazosValidos([{ r: 0, p: '1,1,1' }, { r: 0.1, p: '1,1' }, { r: 0.1, p: '1,1,1;' }, { r: 0.1 }, null, { r: 'x', p: '1,1,1' }]), [], 'no vale');
    igual(trazosValidos('x'), [], 'no es una lista');
    igual(trazosValidos(Array.from({ length: 999 }, () => bueno)).length, MAX_TRAZOS, 'como mucho');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, caso] of Object.entries(casos)) {
    try {
      await caso();
      r.push({ nombre, ok: true });
    } catch (e) {
      r.push({ nombre, ok: false, error: e.message });
    }
  }
  return r;
}
