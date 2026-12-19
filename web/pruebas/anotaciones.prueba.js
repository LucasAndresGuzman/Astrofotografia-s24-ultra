// anotaciones.prueba.js — pruebas de las anotaciones de la astrometría (G2c): de píxel FITS a
// píxel de la vista, qué objetos y líneas caen en la foto y qué etiquetas caben.
// tools/test-proyectos.mjs las corre en Node.
// SPDX-License-Identifier: GPL-3.0-or-later
import { calcularAnotaciones, colocarEtiquetas, fitsAVista, vistaAFits, prioridad } from '../app/anotaciones.js';
import { leerWcs, cieloAPixel } from '../app/astrometria.js';
import { OBJETOS, LINEAS } from '../app/objetos-cielo.js';
import { TARJETAS, cabecera } from './astrometria.prueba.js';

function cerca(a, b, tol, que) {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${que}: ${a} ≠ ${b} (± ${tol})`);
}
function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function cierto(v, que) { if (!v) throw new Error(que); }

// la foto sintética de la cámara principal (2000 × 1500, Orión), con la vista reducida a la mitad
const WCS = leerWcs(cabecera(TARJETAS));
const TAMANO = [2000, 1500], VISTA = [1000, 750];
const buscar = (r, titulo) => r.objetos.find((o) => o.titulo === titulo);

export async function ejecutar() {
  const casos = [
    ['de píxel FITS a la vista: filas al revés y escala', () => {
      // el píxel FITS (1, 1) es el de abajo a la izquierda; en la vista, su centro
      igual(fitsAVista([1, 1], TAMANO, VISTA), [0.25, 749.75], 'esquina de abajo');
      igual(fitsAVista([2000, 1500], TAMANO, VISTA), [999.75, 0.25], 'esquina de arriba');
      igual(fitsAVista([1000.5, 750.5], TAMANO, VISTA), [500, 375], 'centro');
      const [X, Y] = vistaAFits(fitsAVista([123.4, 987.6], TAMANO, VISTA), TAMANO, VISTA);
      cerca(X, 123.4, 1e-9, 'X'); cerca(Y, 987.6, 1e-9, 'Y');
    }],
    ['los datos: objetos con magnitud y líneas de las 88 constelaciones', () => {
      igual(LINEAS.length % 4, 0, 'cuatro números por segmento');
      cierto(LINEAS.length / 4 > 700, `pocos segmentos: ${LINEAS.length / 4}`);
      const sirio = OBJETOS.find((o) => o[1] === 'Sirius');
      igual(sirio[7], -1.46, 'magnitud de Sirio');
      const m42 = OBJETOS.find((o) => o[1] === 'M42');
      igual(m42[8], 66, 'diámetro de M42');
      igual(OBJETOS.filter((o) => o[0] === 'c').length, 88, 'constelaciones');
    }],
    ['Orión con la cámara principal: objetos en su sitio', () => {
      const r = calcularAnotaciones(WCS, { tamano: TAMANO, vista: VISTA });
      cerca(r.escala, 322.8, 0.1, 'escala de la vista');
      for (const nombre of ['Betelgeuse', 'Rigel', 'Sirio', 'Orión', 'M42', 'Aldebarán']) cierto(buscar(r, nombre), `falta ${nombre}`);
      // cada objeto, donde dice el WCS
      for (const o of r.objetos) {
        const f = OBJETOS.find((x) => `${x[0]}:${x[1]}` === o.clave);
        const [x, y] = fitsAVista(cieloAPixel(WCS, f[4], f[5]), TAMANO, VISTA);
        cerca(o.x, x, 1e-6, `x de ${o.titulo}`); cerca(o.y, y, 1e-6, `y de ${o.titulo}`);
        cierto(o.x >= 0 && o.x <= VISTA[0] && o.y >= 0 && o.y <= VISTA[1], `${o.titulo} fuera de la imagen`);
      }
      // el norte arriba y el este a la izquierda (la foto no está volteada)
      const [bet, rig] = [buscar(r, 'Betelgeuse'), buscar(r, 'Rigel')];
      cierto(bet.y < rig.y, 'Betelgeuse (más al norte) tiene que estar más arriba que Rigel');
      cierto(bet.x < rig.x, 'Betelgeuse (más al este) tiene que estar a la izquierda de Rigel');
      // lejos del campo, nada: ni Polaris ni la Cruz del Sur
      cierto(!r.objetos.some((o) => o.clave === 'e:Polaris' || o.clave === 'c:Crux'), 'objetos de fuera del campo');
      cierto(!r.objetos.some((o) => o.clave === 'o:Tres Marías'), 'Tres Marías es solo para buscar');
      // M42 mide 66′ (datos de Siril): unos 6 px de radio a 322″/px de la vista
      cerca(buscar(r, 'M42').radio, 66 * 30 / r.escala, 1e-9, 'radio de M42');
      igual(buscar(r, 'Betelgeuse').radio, 0, 'una estrella no tiene tamaño');
    }],
    ['líneas de las constelaciones: tramos dentro de la imagen', () => {
      const r = calcularAnotaciones(WCS, { tamano: TAMANO, vista: VISTA });
      cierto(r.lineas.length > 30, `pocas líneas: ${r.lineas.length}`);
      for (const l of r.lineas) {
        igual(l.length % 2, 0, 'pares x, y');
        cierto(l.length >= 4, 'al menos dos puntos');
        for (let i = 0; i < l.length; i += 2)
          cierto(l[i] > -160 && l[i] < 1160 && l[i + 1] > -120 && l[i + 1] < 870, `punto lejos: ${l[i]}, ${l[i + 1]}`);
      }
      // el hombro de Orión: hay una línea que pasa por Betelgeuse
      const bet = buscar(r, 'Betelgeuse');
      cierto(r.lineas.some((l) => l.some((v, i) => i % 2 === 0 && Math.hypot(v - bet.x, l[i + 1] - bet.y) < 1)),
        'ninguna línea llega a Betelgeuse');
    }],
    ['en inglés y con tele: nombres y campo pequeño', () => {
      const en = calcularAnotaciones(WCS, { tamano: TAMANO, vista: VISTA, idioma: 'en' });
      cierto(buscar(en, 'Orion') && buscar(en, 'Sirius') && !buscar(en, 'Orión'), 'nombres en inglés');
      // tele 5× hacia M42 (18° × 13,5°): 0,009°/px, 2000 × 1500 px, sin SIP
      const tele = { crpix: [1000.5, 750.5], crval: [83.82, -5.39], cd: [[-0.009, 0], [0, 0.009]] };
      const r = calcularAnotaciones(tele, { tamano: TAMANO });
      igual(r.objetos.filter((o) => o.tipo === 'messier').map((o) => o.titulo).sort(), ['M42', 'M43', 'M78'], 'Messier');
      const m42 = buscar(r, 'M42');
      cerca(m42.radio, 66 * 30 / 32.4, 1e-6, 'M42 se ve grande');
      cierto(!buscar(r, 'Betelgeuse'), 'Betelgeuse queda fuera');
      // al otro lado del cielo, ninguna proyección «por detrás»
      const lejos = calcularAnotaciones({ ...tele, crval: [263.82, 5.39] }, { tamano: TAMANO });
      cierto(!lejos.objetos.some((o) => o.clave === 'm:M42'), 'M42 en las antípodas');
    }],
    ['etiquetas: las importantes primero y sin taparse', () => {
      const e = (titulo, tipo, mag, caja) => ({ titulo, tipo, mag, caja });
      const puestas = colocarEtiquetas([
        e('Rigel', 'estrella', 0.1, [10, 10, 60, 24]),
        e('Orión', 'constelacion', null, [30, 12, 80, 28]),
        e('Saiph', 'estrella', 2.1, [200, 10, 240, 24]),
        e('M42', 'messier', 4, [205, 15, 230, 29]),
        e('Bellatrix', 'estrella', 1.6, [100, 100, 160, 114]),
      ]);
      igual(puestas.map((p) => p.titulo), ['Orión', 'M42', 'Bellatrix'], 'colocadas');
      cierto(prioridad({ tipo: 'estrella', mag: -1.4 }) < prioridad({ tipo: 'estrella', mag: 2 }), 'la más brillante antes');
    }],
  ];
  const r = [];
  for (const [nombre, f] of casos) {
    try { await f(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
