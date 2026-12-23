// puntos-fondo.prueba.js — pruebas de web/app/puntos-fondo.js (H3), en Node y en el navegador.
// SPDX-License-Identifier: GPL-3.0-or-later
import { rectImagen, aFraccion, puntoEn, sitioLupa, repartir, puntosValidos, MAX_PUNTOS } from '../app/puntos-fondo.js';

function igual(a, b, texto) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${texto}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}

export const casos = {
  'dónde queda la imagen en su caja'() {
    igual(rectImagen(600, 300, 1200, 800), { x: 75, y: 0, w: 450, h: 300 }, 'franjas a los lados');
    igual(rectImagen(300, 600, 1200, 800), { x: 0, y: 200, w: 300, h: 200 }, 'franjas arriba y abajo');
    igual(rectImagen(300, 200, 0, 0), { x: 0, y: 0, w: 0, h: 0 }, 'sin imagen');
  },
  'de la pantalla a fracciones de la foto'() {
    const r = { x: 75, y: 0, w: 450, h: 300 };
    igual(aFraccion(r, 300, 75), [0.5, 0.25], 'desde arriba a la izquierda');
    igual(aFraccion(r, 74, 10), null, 'en la franja negra no hay foto');
    igual(aFraccion(r, 20, 400, true), [0, 1], 'arrastrando fuera se queda en el borde');
    igual(aFraccion(r, 225.123, 100), [0.3336, 0.3333], 'cuatro decimales');
    igual(aFraccion({ x: 0, y: 0, w: 0, h: 0 }, 1, 1), null, 'sin imagen');
  },
  'qué punto se toca'() {
    const r = { x: 0, y: 0, w: 100, h: 100 }, p = [[0.1, 0.1], [0.2, 0.1], [0.9, 0.9]];
    igual(puntoEn(p, r, 16, 10, 14), 1, 'el más cercano');
    igual(puntoEn(p, r, 50, 50, 14), -1, 'ninguno cerca');
    igual(puntoEn([], r, 0, 0, 14), -1, 'sin puntos');
  },
  'la lupa no se sale ni queda bajo la punta'() {
    for (const [x, y] of [[0, 0], [206, 400], [411, 914], [411, 0], [0, 914], [150, 100]]) {
      const [lx, ly] = sitioLupa(x, y, 412, 915);
      if (lx < 0 || ly < 0 || lx + 132 > 412 || ly + 132 > 915) throw new Error(`se sale en ${x},${y}: ${lx},${ly}`);
      if (x > lx && x < lx + 132 && y > ly && y < ly + 132) throw new Error(`tapa la punta en ${x},${y}: ${lx},${ly}`);
    }
    igual(sitioLupa(300, 400, 412, 915), [140, 240], 'arriba a la izquierda');
  },
  'repartir y limpiar lo guardado'() {
    const p = repartir();
    igual([p.length, new Set(p.map(String)).size], [12, 12], 'doce distintos');
    igual(puntosValidos(p), p, 'válidos');
    igual(puntosValidos([[0.123456, 1], [2, 0], ['a', 0], [0.5], null, [NaN, 0]]), [[0.1235, 1]], 'fuera lo que no vale');
    igual(puntosValidos('x'), [], 'no es una lista');
    igual(puntosValidos(Array.from({ length: 300 }, () => [0.5, 0.5])).length, MAX_PUNTOS, 'como mucho');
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
