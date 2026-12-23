// consola.prueba.js — pruebas de web/app/consola.js (H4), en Node y en el navegador.
// SPDX-License-Identifier: GPL-3.0-or-later
import { partirLinea, leerScript, revisarScript, problema, completar, prefijoComun, Historial, leerAjustesSiril,
  restaurarAjustes, cambiaAjustes, nombreScript, esFin } from '../app/consola.js';
import { COMANDOS } from '../app/comandos-siril.js';
import { RESUMEN_ES } from '../app/comandos-es.js';
import { generarScript } from '../app/script-siril.js';

function igual(a, b, texto) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${texto}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}

export const casos = {
  'las palabras de una línea, como Siril'() {
    igual(partirLinea('  stack r_luz  rej 3 3\t-out=../x '), ['stack', 'r_luz', 'rej', '3', '3', '-out=../x'], 'espacios y tabuladores');
    igual(partirLinea(`load "M 42" 'a b'`), ['load', 'M 42', 'a b'], 'comillas');
    igual(partirLinea('save -t="a b"'), ['save', '-t="a', 'b"'], 'comillas en medio: no agrupan');
    igual(partirLinea('   '), [], 'vacía');
  },
  'las líneas de un script'() {
    igual(leerScript('\ufeffrequires 1.2.0\r\n\r\n  # hola\n load a \n'),
      [{ n: 1, texto: 'requires 1.2.0', comentario: false }, { n: 3, texto: '# hola', comentario: true }, { n: 4, texto: 'load a', comentario: false }], 'con su número');
  },
  'revisar: lo que Siril rechazaría, con su línea'() {
    const r = revisarScript('# prueba\nload a\nsubskyy 1\nsubsky\nls\npyscript x.py\nstart_ls\nSTAT\nxyzzyx', COMANDOS);
    igual(r.map((x) => x.n), [3, 4, 5, 6, 7, 9], 'líneas');
    igual(r[0].texto, '«subskyy» no es un comando de Siril. ¿Querías «subsky»?', 'sugerencia');
    igual(r[1].texto.startsWith('A «subsky» le faltan datos. Uso: subsky {'), true, 'faltan datos');
    igual(r[5].texto, '«xyzzyx» no es un comando de Siril.', 'sin parecido');
    igual([problema('load "a b"', COMANDOS), problema('# x', COMANDOS), problema('', COMANDOS)], [null, null, null], 'sin problemas');
  },
  'revisar: tras «exit» no se mira, y los scripts de la app pasan'() {
    igual(revisarScript('load a\nexit\nnada', COMANDOS), [], 'lo de después no se ejecuta');
    igual([esFin('EXIT'), esFin('exit 1'), esFin('exits')], [true, true, false], 'esFin');
    for (const camara of ['color', 'mono', 'rgb'])
      igual(revisarScript(generarScript({ tomas: { lights: 20, darks: 10, flats: 15, biases: 30 }, camara }).texto, COMANDOS), [], camara);
  },
  'completar: comandos, opciones y archivos'() {
    const c = (x, archivos) => completar(x, x.length, COMANDOS, archivos);
    igual(c('subs'), { desde: 0, opciones: ['subsky'] }, 'comando');
    igual(c('start').opciones, [], 'los que aquí no valen no se ofrecen');
    igual(c('').opciones, [], 'sin nada escrito');
    igual(c('subsky -sm'), { desde: 7, opciones: ['-smooth=', '-smoothness='] }, 'opciones del uso');
    igual(c('subsky -dither -di').opciones, [], 'las puestas no se repiten');
    igual(c('load re', ['resultado.fit', 'Resto uno.fit', 'luz.fit']).opciones, ['resultado.fit', '"Resto uno.fit"'], 'archivos');
    igual(c('# su').opciones, [], 'comentarios');
    igual(completar('sta luz', 3, COMANDOS).opciones, ['stack', 'stack_mpp', 'stackall', 'stat'], 'a mitad de línea');
    igual([prefijoComun(['stack', 'stat']), prefijoComun([]), prefijoComun(['a', 'b'])], ['sta', '', ''], 'lo común');
  },
  'historial: atrás, adelante y lo que se escribía'() {
    const h = new Historial(['uno', 7, 'dos'], 3);
    igual([h.mover(-1, 'a medias'), h.mover(-1, 'dos'), h.mover(-1, 'uno')], ['dos', 'uno', null], 'atrás');
    igual([h.mover(1, 'uno'), h.mover(1, 'dos'), h.mover(1, 'a medias')], ['dos', 'a medias', null], 'adelante');
    h.añadir('dos'); h.añadir('tres'); h.añadir('cuatro');
    igual(h.lineas, ['dos', 'tres', 'cuatro'], 'sin repetir seguidos y con tope');
    igual(new Historial(null).lineas, [], 'guardado dañado');
  },
  'ajustes: lo que cambió un script se puede deshacer'() {
    const a = leerAjustesSiril([{ texto: 'Running command: get' }, { texto: 'core.wd = /opfs/x\n' }, { texto: 'core.extension = .fit' }, { texto: 'core.mem_ratio = 0.9' }, 'gui.vacio = ']);
    igual(a, { 'core.extension': '.fit', 'core.mem_ratio': '0.9', 'gui.vacio': '' }, 'leídos, sin la carpeta');
    igual(restaurarAjustes(a, { ...a, 'core.extension': '.fits' }), ['set core.extension=.fit'], 'solo lo cambiado');
    igual(['setext fits', ' SET core.x=1', 'stat', 'reset'].map(cambiaAjustes), [true, true, false, false], 'cuáles pueden cambiarlos');
  },
  'nombres de script'() {
    igual(['Mi script', 'a/b:c.ssf', '  ..  ', '', '../x', 'Órbita.SSF'].map(nombreScript), ['Mi script.ssf', 'a_b_c.ssf', null, null, '_x.ssf', 'Órbita.ssf'], 'limpios');
  },
  'los resúmenes en español son de comandos que existen'() {
    const hay = new Set(COMANDOS.map((c) => c[0]));
    igual(Object.keys(RESUMEN_ES).filter((c) => !hay.has(c)), [], 'sobran');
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
