// copia.prueba.js — copia de un proyecto en un ZIP (E18d, copia.js). ejecutar() → [{nombre, ok, error?}].
// SPDX-License-Identifier: GPL-3.0-or-later
// Que el ZIP lo abran otros programas lo comprueba tools/test-copia.sh con Python.
import { crc32, componerZip, leerZip, medirCopia, hacerCopia, abrirCopia, restaurarCopia, sobra } from '../app/copia.js';
import { Proyectos } from '../app/proyectos.js';
import { AlmacenMemoria } from '../app/almacen.js';

const bytes = (x) => new TextEncoder().encode(x);

/** Como el OPFS: la fecha de un archivo es la de su última escritura, no la de ahora. */
class AlmacenFechado extends AlmacenMemoria {
  #fechas = new Map();
  #reloj = 1_790_000_000_000;
  async escribir(ruta, datos) { await super.escribir(ruta, datos); this.#fechas.set(ruta, this.#reloj += 5000); }
  async archivo(ruta) {
    const f = await super.archivo(ruta);
    return new File([f], f.name, { lastModified: this.#fechas.get(ruta) ?? 0 });
  }
}

/** Un proyecto con de todo, incluido lo que no va en la copia. */
export async function proyectoDePrueba() {
  const a = new AlmacenFechado();
  let n = 0;
  const repo = new Proyectos(a, { reloj: () => new Date('2027-01-01T22:00:00Z'), nuevoId: () => `p-${++n}` });
  const p = await repo.crear('M42 Orión');
  const foto = (nombre, tam, k) => new File([Uint8Array.from({ length: tam }, (_, i) => (i * k) & 255)], nombre);
  await repo.añadirTomas(p.id, 'lights', [foto('luz 1.dng', 5000, 3), foto('luz_2.dng', 7001, 5)]);
  await repo.añadirTomas(p.id, 'darks', [foto('oscura.dng', 9, 7)]);
  const c = repo.carpeta(p.id);
  await a.escribir(`${c}/resultado.fit`, Uint8Array.from({ length: 30000 }, (_, i) => i % 251));
  await a.escribir(`${c}/edicion.json`, '{"version":1}');
  await a.escribir(`${c}/vacio.txt`, '');
  await a.escribir(`${c}/astrometria.json`, JSON.stringify({ version: 1, resultadoModificado: (await a.archivo(`${c}/resultado.fit`)).lastModified }));
  for (const x of ['process/light_00001.fit', 'masters/dark_stacked.fit', 'exportar.png', 'edicion-base.fit', 'edicion-base-2.fit', 'edicion-previa.jpg', 'edicion-mascara.fit', '.consola.fit'])
    await a.escribir(`${c}/${x}`, 'no va');
  return { a, repo, p };
}

const DENTRO = ['proyecto.json', 'astrometria.json', 'darks/oscura.dng', 'edicion.json', 'lights/luz_1.dng', 'lights/luz_2.dng', 'resultado.fit', 'vacio.txt'];

function igual(a, b, que) {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${que}: ${x} ≠ ${y}`);
}
async function falla(fn, codigo, que) {
  try { await fn(); } catch (e) { igual(e.codigo, codigo, `${que} (${e.message})`); return; }
  throw new Error(`${que}: no falló`);
}
/** Otro ZIP con las mismas entradas, cambiadas por fn. */
async function rehacer(blob, fn) {
  const l = (await leerZip(blob)).map(({ ruta, blob: b, crc }) => ({ ruta, blob: b, crc, fecha: 0 }));
  return componerZip(fn(l) ?? l);
}

const casos = {
  'CRC-32: valor conocido y por partes'() {
    igual(crc32(bytes('123456789')).toString(16), 'cbf43926', 'conocido');
    igual(crc32(bytes('6789'), crc32(bytes('12345'))), crc32(bytes('123456789')), 'por partes');
  },
  async 'la copia lleva el proyecto y no lo que la app vuelve a hacer'() {
    const { a, repo, p } = await proyectoDePrueba();
    const avance = [];
    const { blob, archivos } = await hacerCopia(a, repo, p.id, { alProgreso: (x) => avance.push(x) });
    igual((await leerZip(blob)).map((e) => e.ruta).sort(), [...DENTRO].sort(), 'archivos');
    igual([archivos, (await leerZip(blob))[0].ruta], [8, 'proyecto.json'], 'la ficha, la primera');
    const m = await medirCopia(a, repo, p.id);
    igual([m.archivos, m.fotos], [8, 3], 'medida');
    igual([avance.at(-1).hechos, avance.at(-1).totalBytes], [8, m.bytes], 'progreso');
    igual([sobra('process/x'), sobra('exportar.tif'), sobra('resultado.fit'), sobra('lights/exportar.png')], [true, true, false, false], 'lo que sobra');
  },
  async 'ida y vuelta: el proyecto restaurado es igual y el primero no se toca'() {
    const { a, repo, p } = await proyectoDePrueba();
    const { blob } = await hacerCopia(a, repo, p.id);
    const copia = await abrirCopia(blob);
    igual([copia.ficha.nombre, copia.fotos], ['M42 Orión', 3], 'índice');
    const q = await restaurarCopia(a, repo, copia);
    igual([q.nombre, q.recuento, q.id !== p.id, q.creado], ['M42 Orión (copia)', { lights: 2, darks: 1, flats: 0, biases: 0 }, true, p.creado], 'ficha');
    for (const r of DENTRO.filter((x) => !x.endsWith('.json')))
      igual(crc32(await a.leer(`${repo.carpeta(q.id)}/${r}`)), crc32(await a.leer(`${repo.carpeta(p.id)}/${r}`)), r);
    igual((await restaurarCopia(a, repo, copia)).nombre, 'M42 Orión (copia 2)', 'otra vez');
    igual((await repo.obtener(p.id)).nombre, 'M42 Orión', 'el primero');
  },
  async 'la astrometría sigue valiendo para el resultado restaurado; si era vieja, sigue vieja'() {
    const { a, repo, p } = await proyectoDePrueba();
    const alDia = async (id) => JSON.parse(await a.leerTexto(`${repo.carpeta(id)}/astrometria.json`)).resultadoModificado ===
      (await a.archivo(`${repo.carpeta(id)}/resultado.fit`)).lastModified;
    const pasar = async () => (await restaurarCopia(a, repo, await abrirCopia((await hacerCopia(a, repo, p.id)).blob))).id;
    igual([await alDia(p.id), await alDia(await pasar())], [true, true], 'al día');
    await a.escribir(`${repo.carpeta(p.id)}/resultado.fit`, 'otro resultado');
    igual([await alDia(p.id), await alDia(await pasar())], [false, false], 'vieja');
  },
  async 'ZIP64 (más de 4 GB): se lee igual'() {
    const { a, repo, p } = await proyectoDePrueba();
    const normal = await leerZip((await hacerCopia(a, repo, p.id)).blob);
    const grande = await leerZip((await hacerCopia(a, repo, p.id, { limite: 6000 })).blob);
    igual(grande.map(({ ruta, tamaño, crc }) => [ruta, tamaño, crc]), normal.map(({ ruta, tamaño, crc }) => [ruta, tamaño, crc]), 'entradas');
    igual(crc32(new Uint8Array(await grande.at(-2).blob.arrayBuffer())), grande.at(-2).crc, 'contenido');
  },
  async 'rehecho en un ordenador: dentro de una carpeta y comprimido'() {
    const { a, repo, p } = await proyectoDePrueba();
    const { blob } = await hacerCopia(a, repo, p.id);
    const enCarpeta = await abrirCopia(await rehacer(blob, (l) => l.map((e) => ({ ...e, ruta: `M42/${e.ruta}` }))));
    igual([enCarpeta.fotos, enCarpeta.entradas.some((e) => e.ruta.startsWith('M42'))], [3, false], 'carpeta');
    const copia = await abrirCopia(blob);
    const e = copia.entradas.find((x) => x.ruta === 'resultado.fit');
    e.blob = await new Response(e.blob.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob();
    e.metodo = 8;
    const q = await restaurarCopia(a, repo, copia);
    igual(crc32(await a.leer(`${repo.carpeta(q.id)}/resultado.fit`)), e.crc, 'comprimido');
  },
  async 'copias que no valen: otra cosa, cortada, dañada o más nueva'() {
    const { a, repo, p } = await proyectoDePrueba();
    const { blob } = await hacerCopia(a, repo, p.id);
    await falla(() => abrirCopia(new Blob(['hola'])), 'no-es-copia', 'texto');
    await falla(() => abrirCopia(new Blob([])), 'no-es-copia', 'vacío');
    await falla(async () => abrirCopia(await rehacer(blob, (l) => l.filter((e) => e.ruta !== 'proyecto.json'))), 'no-es-copia', 'otro ZIP');
    await falla(() => abrirCopia(blob.slice(0, blob.size - 500)), 'danada', 'cortada');
    const ficha = new Blob([JSON.stringify({ formato: 99, nombre: 'x' })]);
    await falla(async () => abrirCopia(await rehacer(blob, (l) => l.map((e) => (e.ruta === 'proyecto.json' ? { ...e, blob: ficha } : e)))), 'mas-nueva', 'más nueva');
    // un byte cambiado en una foto: se nota al restaurar y no queda nada
    const d = new Uint8Array(await blob.arrayBuffer());
    d[d.length >> 1] ^= 1;
    await falla(async () => restaurarCopia(a, repo, await abrirCopia(new Blob([d]))), 'danada', 'dañada');
    igual((await a.listar('proyectos')).length, 1, 'sin restos');
  },
  async 'rutas peligrosas o que no son fotos: no entran'() {
    const { a, repo, p } = await proyectoDePrueba();
    const malas = ['../fuera.txt', 'lights/../../x.dng', '/abs.txt', 'lights/otra/x.dng', 'lights/guion.ssf', 'process/x.fit', 'a\\b.txt'];
    const copia = await abrirCopia(await rehacer((await hacerCopia(a, repo, p.id)).blob,
      (l) => [...l, ...malas.map((ruta) => ({ ruta, blob: new Blob(['x']), crc: crc32(bytes('x')), fecha: 0 }))]));
    igual(copia.entradas.map((e) => e.ruta).sort(), DENTRO.filter((x) => x !== 'proyecto.json').sort(), 'entradas');
  },
  async 'cancelar: ni copia ni proyecto a medias'() {
    const { a, repo, p } = await proyectoDePrueba();
    const c = new AbortController();
    await falla(() => hacerCopia(a, repo, p.id, { señal: c.signal, alProgreso: (x) => { if (x.hechos === 2) c.abort(); } }), 'cancelada', 'guardar');
    const copia = await abrirCopia((await hacerCopia(a, repo, p.id)).blob);
    const d = new AbortController();
    await falla(() => restaurarCopia(a, repo, copia, { señal: d.signal, alProgreso: (x) => { if (x.hechos === 3) d.abort(); } }), 'cancelada', 'restaurar');
    igual((await a.listar('proyectos')).length, 1, 'sin restos');
  },
};

export async function ejecutar() {
  const r = [];
  for (const [nombre, fn] of Object.entries(casos)) {
    try { await fn(); r.push({ nombre, ok: true }); } catch (e) { r.push({ nombre, ok: false, error: e.message }); }
  }
  return r;
}
