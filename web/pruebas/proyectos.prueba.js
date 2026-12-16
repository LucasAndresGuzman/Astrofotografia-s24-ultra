// proyectos.prueba.js — pruebas unitarias del repositorio de proyectos (E2).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Los mismos casos corren sobre cada almacén (tools/test-proyectos.sh):
//   en Node con AlmacenMemoria y en Chromium con AlmacenOpfs (el OPFS real).
// ejecutar(nuevoAlmacen) → [{nombre, ok, error?}]; nuevoAlmacen() da un almacén vacío.
import { Proyectos, ErrorProyecto, TIPOS, nombreSeguro } from '../app/proyectos.js';

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
function cierto(c, que) { if (!c) throw new Error(que); }
async function falla(promesa, codigo) {
  try { await promesa; } catch (e) {
    if (e instanceof ErrorProyecto && e.codigo === codigo) return;
    throw new Error(`esperaba error ${codigo}, salió ${e.codigo ?? e.message}`);
  }
  throw new Error(`esperaba error ${codigo} y no falló`);
}

// reloj que avanza un minuto en cada consulta e ids previsibles
function repo(almacen) {
  let t = Date.UTC(2026, 11, 14, 20, 0);
  let n = 0;
  return new Proyectos(almacen, {
    reloj: () => new Date((t += 60_000)),
    nuevoId: () => `p-prueba-${++n}`,
  });
}
const archivo = (nombre, bytes = 10) => new File([new Uint8Array(bytes).fill(7)], nombre);

const casos = {
  async 'empieza sin proyectos'(a) {
    igual(await repo(a).listar(), [], 'lista');
  },

  async 'crear deja la ficha y las cuatro carpetas'(a) {
    const r = repo(a);
    const p = await r.crear('  Orión   en  enero ');
    igual(p.nombre, 'Orión en enero', 'nombre normalizado');
    igual(p.recuento, { lights: 0, darks: 0, flats: 0, biases: 0 }, 'recuento');
    igual((await a.listar(r.carpeta(p.id))).map((x) => `${x.tipo}:${x.nombre}`),
      ['carpeta:biases', 'carpeta:darks', 'carpeta:flats', 'carpeta:lights', 'archivo:proyecto.json'], 'contenido');
    const f = JSON.parse(await a.leerTexto(`${r.carpeta(p.id)}/proyecto.json`));
    igual([f.formato, f.id, f.nombre, f.creado === f.modificado], [1, p.id, 'Orión en enero', true], 'ficha');
    igual((await r.obtener(p.id)).nombre, 'Orión en enero', 'obtener');
  },

  async 'nombres no válidos o repetidos'(a) {
    const r = repo(a);
    await falla(r.crear('   '), 'nombre-vacio');
    await falla(r.crear('x'.repeat(81)), 'nombre-largo');
    await r.crear('x'.repeat(80));
    await r.crear('M42');
    await falla(r.crear('m42'), 'nombre-repetido');
    await falla(r.crear(' M42 '), 'nombre-repetido');
    igual((await r.listar()).length, 2, 'solo dos creados');
  },

  async 'lista del más reciente al más antiguo, con recuento'(a) {
    const r = repo(a);
    const p1 = await r.crear('Primero');
    const p2 = await r.crear('Segundo');
    igual((await r.listar()).map((p) => p.nombre), ['Segundo', 'Primero'], 'orden al crear');
    await r.añadirTomas(p1.id, 'darks', [archivo('d1.fit'), archivo('d2.fit')]);
    const l = await r.listar();
    igual(l.map((p) => p.nombre), ['Primero', 'Segundo'], 'añadir tomas lo sube');
    igual(l[0].recuento, { lights: 0, darks: 2, flats: 0, biases: 0 }, 'recuento');
    igual(l[1].id, p2.id, 'ids');
  },

  async 'renombrar mantiene id y tomas'(a) {
    const r = repo(a);
    const p = await r.crear('Andrómeda');
    await r.añadirTomas(p.id, 'lights', [archivo('a.fits')]);
    await r.crear('Pléyades');
    await falla(r.renombrar(p.id, 'pléyades'), 'nombre-repetido');
    await falla(r.renombrar(p.id, ''), 'nombre-vacio');
    const q = await r.renombrar(p.id, 'M31 Andrómeda');
    igual([q.id, q.nombre, q.creado, q.recuento.lights], [p.id, 'M31 Andrómeda', p.creado, 1], 'renombrado');
    cierto(q.modificado > p.modificado, 'modificado avanza');
    await r.renombrar(p.id, 'm31 andrómeda');  // cambiar solo mayúsculas del mismo proyecto vale
    await falla(r.renombrar('p-no-esta', 'Otro'), 'no-existe');
  },

  async 'borrar quita el proyecto entero y nada más'(a) {
    const r = repo(a);
    const p = await r.crear('Borrar');
    const q = await r.crear('Quedar');
    await r.añadirTomas(p.id, 'flats', [archivo('f.fit')]);
    await a.escribir('sesion-abc/otro.fit', 'x');  // carpeta de sesión del motor: no se toca
    await r.borrar(p.id);
    igual((await r.listar()).map((x) => x.id), [q.id], 'queda uno');
    cierto(!(await a.existe(r.carpeta(p.id))), 'carpeta borrada');
    cierto(await a.existe('sesion-abc/otro.fit'), 'sesión intacta');
    await falla(r.obtener(p.id), 'no-existe');
    await r.borrar(p.id);  // borrar dos veces no falla
    await falla(r.borrar('../sesion-abc'), 'no-existe');
    cierto(await a.existe('sesion-abc/otro.fit'), 'sesión intacta tras ruta maliciosa');
  },

  async 'añadir tomas: filtra, limpia nombres y no pisa'(a) {
    const r = repo(a);
    const p = await r.crear('Tomas');
    const vistos = [];
    const res = await r.añadirTomas(p.id, 'lights', [
      archivo('light 10.fits', 2880), archivo('light 2.fits', 2880), archivo('notas.txt'),
      archivo('IMG_0001.CR3'), archivo('ñandú (1).dng'), archivo('foto.jpeg'),
    ], (h, t, n) => vistos.push(`${h}/${t} ${n}`));
    igual(res.rechazadas, ['notas.txt'], 'rechazadas');
    igual(res.añadidas.map((x) => x.nombre), ['foto.jpeg', 'IMG_0001.CR3', 'light_2.fits', 'light_10.fits', 'nandu_1_.dng'], 'nombres limpios, orden natural');
    igual(vistos.length, 5, 'progreso por archivo');
    igual(vistos.at(-1), '5/5 ñandú (1).dng', 'último progreso');
    // una segunda tanda con los mismos nombres no pisa: añade 2_
    const res2 = await r.añadirTomas(p.id, 'lights', [archivo('light 2.fits', 5)]);
    igual(res2.añadidas[0].nombre, '2_light_2.fits', 'sin pisar');
    const t = await r.tomas(p.id, 'lights');
    igual(t.map((x) => x.nombre), ['2_light_2.fits', 'foto.jpeg', 'IMG_0001.CR3', 'light_2.fits', 'light_10.fits', 'nandu_1_.dng'], 'lista de tomas');
    igual(t.find((x) => x.nombre === 'light_2.fits').tamaño, 2880, 'tamaño conservado');
    igual([...(await a.leer(`${r.carpeta(p.id)}/lights/light_2.fits`)).slice(0, 3)], [7, 7, 7], 'contenido copiado');
    igual((await r.tomas(p.id, 'darks')).length, 0, 'otros tipos vacíos');
  },

  async 'añadir tomas: repetidas (mismo nombre y tamaño) se saltan'(a) {
    const r = repo(a);
    const p = await r.crear('Repetidas');
    await r.añadirTomas(p.id, 'darks', [archivo('dark 1.fit', 100), archivo('dark_2.fit', 100)]);
    const res = await r.añadirTomas(p.id, 'darks', [archivo('dark 1.fit', 100), archivo('dark_2.fit', 99), archivo('dark_3.fit', 100)]);
    igual(res.repetidas, ['dark 1.fit'], 'repetida: mismo nombre limpio y tamaño');
    igual(res.añadidas.map((x) => x.nombre), ['2_dark_2.fit', 'dark_3.fit'], 'otro tamaño sí entra, sin pisar');
    // dentro de la misma tanda, el mismo archivo dos veces entra una
    const res2 = await r.añadirTomas(p.id, 'darks', [archivo('dark 9.fit', 5), archivo('dark 9.fit', 5)]);
    igual([res2.añadidas.length, res2.repetidas.length], [1, 1], 'misma tanda');
    const res3 = await r.añadirTomas(p.id, 'darks', [archivo('dark 1.fit', 100)], { omitirRepetidas: false });
    igual(res3.añadidas.map((x) => x.nombre), ['2_dark_1.fit'], 'omitirRepetidas: false');
  },

  async 'añadir tomas: cancelar a mitad deja lo copiado'(a) {
    const r = repo(a);
    const p = await r.crear('Cancelar');
    const parar = new AbortController();
    const res = await r.añadirTomas(p.id, 'lights', Array.from({ length: 10 }, (_, i) => archivo(`l${i + 1}.fit`)), {
      señal: parar.signal,
      alProgreso: (h) => { if (h === 4) parar.abort(); },
    });
    igual([res.cancelado, res.añadidas.length], [true, 4], 'cancelado tras 4');
    igual((await r.tomas(p.id, 'lights')).length, 4, 'en el almacén, 4');
    const sin = await r.añadirTomas(p.id, 'lights', [archivo('x.fit')], { señal: AbortSignal.abort() });
    igual([sin.cancelado, sin.añadidas.length], [true, 0], 'ya cancelada: no copia nada');
  },

  async 'quitar una toma'(a) {
    const r = repo(a);
    const p = await r.crear('Quitar');
    await r.añadirTomas(p.id, 'biases', [archivo('b1.fit'), archivo('b2.fit')]);
    await r.quitarToma(p.id, 'biases', 'b1.fit');
    igual((await r.tomas(p.id, 'biases')).map((x) => x.nombre), ['b2.fit'], 'queda una');
    await falla(r.quitarToma(p.id, 'biases', '../proyecto.json'), 'no-existe');
    cierto(await a.existe(`${r.carpeta(p.id)}/proyecto.json`), 'ficha intacta');
  },

  async 'quitar y mover varias tomas (E5)'(a) {
    const r = repo(a);
    const p = await r.crear('Mover');
    await r.añadirTomas(p.id, 'darks', [archivo('f1.fit', 11), archivo('f2.fit', 12), archivo('d3.fit', 13)]);
    await r.añadirTomas(p.id, 'flats', [archivo('f1.fit', 99)]);
    const antes = (await r.obtener(p.id)).modificado;
    const m = await r.moverTomas(p.id, 'darks', 'flats', ['f1.fit', 'f2.fit']);
    igual(m, [{ nombre: 'f1.fit', nuevo: '2_f1.fit' }, { nombre: 'f2.fit', nuevo: 'f2.fit' }], 'nombres en el destino');
    igual((await r.tomas(p.id, 'darks')).map((t) => t.nombre), ['d3.fit'], 'quedan en el origen');
    igual((await r.tomas(p.id, 'flats')).map((t) => `${t.nombre}:${t.tamaño}`), ['2_f1.fit:11', 'f1.fit:99', 'f2.fit:12'], 'llegan enteras');
    cierto((await r.obtener(p.id)).modificado > antes, 'mover cambia la fecha');
    igual(await r.moverTomas(p.id, 'flats', 'flats', ['f2.fit']), [{ nombre: 'f2.fit', nuevo: 'f2.fit' }], 'mismo tipo: nada');
    await falla(r.moverTomas(p.id, 'flats', 'darks', ['../proyecto.json']), 'no-existe');
    await falla(r.moverTomas(p.id, 'flats', 'luz', ['f2.fit']), 'tipo-desconocido');
    let error = null;
    try { await r.moverTomas(p.id, 'darks', 'biases', ['no-esta.fit']); } catch (e) { error = e; }
    cierto(error && error.codigo === 'no-existe', 'mover una que no está falla');
    await r.quitarTomas(p.id, 'flats', ['2_f1.fit', 'f2.fit']);
    igual((await r.tomas(p.id, 'flats')).map((t) => t.nombre), ['f1.fit'], 'quitar varias');
    await falla(r.quitarTomas(p.id, 'flats', ['..']), 'no-existe');
    igual((await r.obtener(p.id)).recuento, { lights: 0, darks: 1, flats: 1, biases: 0 }, 'recuento final');
    // el File de una toma, para las miniaturas
    const f = await r.archivoToma(p.id, 'flats', 'f1.fit');
    igual([f.name, f.size, (await f.slice(0, 3).arrayBuffer()).byteLength], ['f1.fit', 99, 3], 'archivoToma: File que se lee por trozos');
    await falla(r.archivoToma(p.id, 'flats', 'no-esta.fit'), 'no-existe');
    await falla(r.archivoToma(p.id, 'flats', '../proyecto.json'), 'no-existe');
    await falla(r.archivoToma(p.id, 'otros', 'f1.fit'), 'tipo-desconocido');
  },

  async 'tipos desconocidos y proyectos que no existen'(a) {
    const r = repo(a);
    const p = await r.crear('Tipos');
    await falla(r.añadirTomas(p.id, 'otros', [archivo('a.fit')]), 'tipo-desconocido');
    await falla(r.tomas(p.id, 'light'), 'tipo-desconocido');
    await falla(r.añadirTomas('p-no-esta', 'lights', [archivo('a.fit')]), 'no-existe');
    igual(TIPOS.map((t) => t.clave), ['lights', 'darks', 'flats', 'biases'], 'tipos');
  },

  async 'una ficha dañada no rompe la lista y se puede borrar'(a) {
    const r = repo(a);
    const p = await r.crear('Bueno');
    await a.escribir('proyectos/p-roto/proyecto.json', '{ esto no es JSON');
    await a.escribir('proyectos/p-roto/lights/x.fit', 'x');
    await a.escribir('proyectos/suelto.txt', 'archivo suelto: se ignora');
    const l = await r.listar();
    igual(l.map((x) => [x.id, !!x.dañado]), [[p.id, false], ['p-roto', true]], 'lista');
    igual(l[1].recuento.lights, 1, 'recuento del dañado');
    await falla(r.obtener('p-roto'), 'no-existe');
    await r.borrar('p-roto');
    igual((await r.listar()).length, 1, 'dañado borrado');
  },

  async 'el repositorio se puede reabrir (persistencia en el almacén)'(a) {
    const p = await repo(a).crear('Persistente');
    await repo(a).añadirTomas(p.id, 'lights', [archivo('a.fit')]);
    const otro = new Proyectos(a);  // otra instancia, como al recargar la página
    igual((await otro.listar()).map((x) => [x.nombre, x.recuento.lights]), [['Persistente', 1]], 'reabierto');
  },

  async 'nombreSeguro'() {
    const u = new Set();
    igual(['a b.fit', 'A_B.fit', 'á b.fit', '...', 'ok-1.fits'].map((n) => nombreSeguro(n, u)),
      ['a_b.fit', '2_A_B.fit', '3_a_b.fit', 'archivo...', 'ok-1.fits'], 'nombres');
  },
};

export async function ejecutar(nuevoAlmacen) {
  const r = [];
  for (const [nombre, fn] of Object.entries(casos)) {
    try {
      await fn(await nuevoAlmacen());
      r.push({ nombre, ok: true });
    } catch (e) {
      r.push({ nombre, ok: false, error: e.message });
    }
  }
  return r;
}
