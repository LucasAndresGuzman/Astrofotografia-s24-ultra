// encuadre.prueba.js — pruebas de la cuenta del visor (E9): ajustar, zoom con punto fijo,
// límites, pellizco y doble toque. tools/test-proyectos.mjs las corre en Node y en Chromium.
// Los gestos de verdad (toques y ratón en el navegador) los prueba tools/capturas-web.sh.
// ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
import { Encuadre, ZOOM_MAX, esDobleToque } from '../app/encuadre.js';

function cerca(a, b, que, tol = 1e-6) {
  if (Math.abs(a - b) > tol) throw new Error(`${que}: ${a} ≠ ${b}`);
}
function cierto(c, que) { if (!c) throw new Error(que); }
// imagen de 1200×800 en un marco de 400×600 (móvil en vertical)
const nuevo = (opc = {}) => new Encuadre({ ancho: 1200, alto: 800, ...opc }).marco(400, 600);

const casos = {
  'ajustada: cabe entera y centrada'() {
    const e = nuevo();
    cerca(e.escala, 1 / 3, 'escala');
    cerca(e.x, 0, 'x');
    cerca(e.y, (600 - 800 / 3) / 2, 'y centrada');
    cierto(e.ajustada, 'ajustada');
  },

  'zoom: el punto bajo el dedo no se mueve'() {
    const e = nuevo();
    const antes = e.aImagen(300, 250);
    e.zoomEn(1, 300, 250);
    const despues = e.aImagen(300, 250);
    cerca(despues[0], antes[0], 'x de la imagen');
    cerca(despues[1], antes[1], 'y de la imagen');
    cerca(e.escala, 1, 'escala');
  },

  'límites: ni más pequeña que ajustada ni más de 800 %'() {
    const e = nuevo();
    e.zoomEn(0.01);
    cerca(e.escala, 1 / 3, 'mínimo');
    e.zoomEn(100);
    cerca(e.escala, ZOOM_MAX, 'máximo');
    cerca(e.porcentaje, 800, 'porcentaje');
  },

  'arrastrar: no deja hueco en los bordes'() {
    const e = nuevo().zoomEn(1, 200, 300);
    e.mover(5000, 5000);
    cerca(e.x, 0, 'borde izquierdo');
    cerca(e.y, 0, 'borde superior');
    e.mover(-9000, -9000);
    cerca(e.x, 400 - 1200, 'borde derecho');
    cerca(e.y, 600 - 800, 'borde inferior');
  },

  'arrastrar ajustada: no se mueve (cabe entera)'() {
    const e = nuevo();
    const [x, y] = [e.x, e.y];
    e.mover(50, -70);
    cerca(e.x, x, 'x');
    cerca(e.y, y, 'y');
  },

  'pellizco: el punto entre los dedos los sigue al moverse'() {
    const e = nuevo().zoomEn(0.5, 200, 300);
    const [ix, iy] = e.aImagen(200, 300);
    // los dedos se separan al doble y su punto medio baja 40 px
    e.colocar(e.escala * 2, ix, iy, 200, 340);
    cerca(e.escala, 1, 'escala');
    const [jx, jy] = e.aImagen(200, 340);
    cerca(jx, ix, 'x de la imagen');
    cerca(jy, iy, 'y de la imagen');
  },

  'doble toque: a 100 % en ese punto y vuelta a ajustada'() {
    const e = nuevo();
    const antes = e.aImagen(100, 300);
    e.alternar(100, 300);
    cerca(e.porcentaje, 100, '100 %');
    cerca(e.escala, 1, 'escala');
    const [ix, iy] = e.aImagen(100, 300);
    cerca(ix, antes[0], 'x de la imagen');
    cerca(iy, antes[1], 'y de la imagen');
    e.alternar(100, 300);
    cierto(e.ajustada, 'vuelve a ajustada');
  },

  'doble toque: si 100 % es menos que ajustada, al doble'() {
    const e = new Encuadre({ ancho: 300, alto: 200 }).marco(1200, 900);   // imagen pequeña
    cerca(e.escala, 4, 'ajustada amplía');
    e.alternar(600, 450);
    cerca(e.escala, 8, 'el doble (y el máximo)');
  },

  'doble toque: cerca en el tiempo y en el sitio'() {
    const a = { x: 100, y: 100, t: 1000 };
    cierto(esDobleToque(a, { x: 110, y: 95, t: 1200 }), '200 ms y 11 px: sí');
    cierto(!esDobleToque(a, { x: 100, y: 100, t: 1400 }), '400 ms: no');
    cierto(!esDobleToque(a, { x: 140, y: 100, t: 1100 }), '40 px: no');
    cierto(!esDobleToque(null, a), 'sin toque anterior: no');
  },

  'porcentaje respecto al resultado original'() {
    // vista previa de la mitad del resultado (factor 0,5) y pantalla con 3 píxeles por px CSS
    const e = nuevo({ factor: 0.5, dpr: 3 });
    cerca(e.unoAUno, 1 / 1.5, '1:1');
    e.zoomEn(e.unoAUno);
    cerca(e.porcentaje, 100, '100 %');
    cerca(e.maximo, ZOOM_MAX / 1.5, 'máximo');
  },

  'girar el móvil: sigue ajustada, o conserva el centro'() {
    const e = nuevo();
    e.marco(900, 400);
    cerca(e.escala, 0.5, 'ajustada en horizontal');
    cerca(e.x, 150, 'centrada');
    e.zoomEn(2, 450, 200);
    const c = e.aImagen(450, 200);
    e.marco(400, 900);
    const d = e.aImagen(200, 450);
    cerca(d[0], c[0], 'x del centro');
    cerca(d[1], c[1], 'y del centro');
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
