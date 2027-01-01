// vista-proyecto.js — un proyecto: sus tomas por tipo e importar fotos (E4); miniaturas,
// elegir tomas y pasarlas a otro tipo o quitarlas (E5).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Tomas (E5): una cuadrícula por tipo. Las miniaturas se calculan solo cuando se ven
// (IntersectionObserver), de una en una, y se guardan reducidas en memoria mientras la página
// está abierta. Tocar una miniatura la elige; con alguna elegida aparece abajo una barra para
// pasarlas a otro tipo o quitarlas (con confirmación). El visor a pantalla completa es E9.
//
// Importar en tres pasos:
//   1. elegir o soltar fotos (o carpetas: se entra en ellas); cada tanda se suma a la revisión
//   2. revisión: cada foto con el tipo que propone clasificar.js y por qué; se puede cambiar
//   3. copiar al proyecto con progreso y Cancelar; las que ya estaban se saltan
import { APP } from './nombre.js';
import { Proyectos, TIPOS, EXTENSIONES } from './proyectos.js';
import { clasificar, archivosSoltados, rutaDe } from './clasificar.js';
import { alAbrir, vistaActual, parametroVista } from './vistas.js';
import { tamañoLegible } from './vista-proyectos.js';
import { miniatura, dibujar, formatoDe } from './miniaturas.js';
import { ayudaFallo } from './errores.js';
import { anotarFallo } from './informe.js';
import { t as tr, tn } from './idioma.js';

const $ = (id) => document.getElementById(id);
const PLURAL = { lights: tr('luz'), darks: tr('oscuras'), flats: tr('planas'), biases: tr('bias') };
const SINGULAR = { lights: tr('luz|una'), darks: tr('oscura'), flats: tr('plana'), biases: tr('bias|una') };

function el(etiqueta, { dataset, ariaLabel, ...props } = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  Object.assign(e.dataset, dataset ?? {});
  if (ariaLabel) e.setAttribute('aria-label', ariaLabel);
  e.append(...hijos);
  return e;
}

/** "20 luz · 10 oscuras · 5 bias" de un recuento {tipo: n}. */
function porTipos(cuenta) {
  return TIPOS.filter((t) => cuenta[t.clave]).map((t) => `${cuenta[t.clave]} ${PLURAL[t.clave]}`).join(' · ');
}

export function iniciarProyecto(almacen) {
  const repo = new Proyectos(almacen);
  let id = null;            // proyecto abierto
  let revision = [];        // [{archivo, tipo, motivo}]
  let ignorados = [];       // nombres que no son fotos
  let importando = null;    // AbortController mientras copia

  function aviso(texto) {
    $('aviso-proyecto').hidden = !texto;
    $('aviso-proyecto').textContent = texto ?? '';
  }

  // ── Cabecera: nombre y tomas por tipo ──────────────────────────────────────
  async function abrir() {
    const nuevo = parametroVista();
    if (nuevo !== id && !importando) { revision = []; ignorados = []; pintarRevision(); $('importar-resultado').hidden = true; }
    id = nuevo;
    const gen = ++generacion;
    try {
      // se lee todo antes de pintar: recuento y cuadrícula cambian a la vez
      const p = await repo.obtener(id);
      const listas = await Promise.all(TIPOS.map((t) => repo.tomas(id, t.clave)));
      const hayResultado = await almacen.existe(`proyectos/${id}/vista.jpg`);
      if (gen !== generacion) return;   // otra llamada más reciente ya pinta
      aviso(null);
      $('proyecto-nombre').textContent = p.nombre;
      $('proyecto-tipos').replaceChildren(...TIPOS.map((t) => el('li',
        { dataset: { tipo: t.clave, vacio: String(!p.recuento[t.clave]) } },
        el('strong', { textContent: String(p.recuento[t.clave]) }), ` ${PLURAL[t.clave]}`)));
      $('t-importar').closest('section').hidden = false;
      $('seccion-tomas').hidden = false;
      // procesar (E8): con al menos 2 luces
      const procesable = p.recuento.lights >= 2;
      Object.assign($('ir-procesar'), { href: `#/procesar/${encodeURIComponent(id)}`, hidden: false });
      $('ir-procesar').setAttribute('aria-disabled', String(!procesable));
      $('nota-procesar').hidden = procesable;
      // visor (E9): si ya hay un resultado procesado
      Object.assign($('ir-visor'), { href: `#/visor/${encodeURIComponent(id)}`, hidden: !hayResultado });
      Object.assign($('ir-editar'), { href: `#/editar/${encodeURIComponent(id)}`, hidden: !hayResultado });
      Object.assign($('ir-exportar'), { href: `#/exportar/${encodeURIComponent(id)}`, hidden: !hayResultado });
      Object.assign($('ir-astrometria'), { href: `#/astrometria/${encodeURIComponent(id)}`, hidden: !hayResultado });
      Object.assign($('ir-consola'), { href: `#/consola/${encodeURIComponent(id)}`, hidden: false });
      document.title = `${APP} · ${p.nombre}`;
      pintarTomas(p, listas);
    } catch (e) {
      if (gen !== generacion) return;
      aviso(null);
      $('proyecto-nombre').textContent = tr('Proyecto no encontrado');
      $('proyecto-tipos').replaceChildren();
      $('t-importar').closest('section').hidden = true;
      $('seccion-tomas').hidden = true;
      // sin las miniaturas del proyecto anterior (ocultas, se quedarían sin dibujar)
      $('grupos-tomas').replaceChildren();
      $('ir-procesar').hidden = true;
      $('ir-visor').hidden = true;
      $('ir-editar').hidden = true;
      $('ir-exportar').hidden = true;
      $('ir-astrometria').hidden = true;
      $('ir-consola').hidden = true;
      $('guardar-copia').hidden = true;
      $('ir-calibracion').hidden = true;
      $('nota-procesar').hidden = true;
      elegidas.clear();
      pintarSeleccion();
      aviso(e.codigo === 'no-existe' ? tr('Ese proyecto ya no existe. Vuelve a la lista de proyectos.') : tr('No se pudo abrir: {error}', { error: e.message }));
    }
    $('proyecto-tipos').dataset.listo = 'si';
  }

  // ── Tomas: miniaturas por tipo (E5) ────────────────────────────────────────
  const elegidas = new Map();   // "tipo/nombre" → {tipo, nombre}
  const hechas = new Map();     // "id/tipo/nombre|tamaño" → ImageBitmap reducido (o {error})
  const cola = [];
  let pintado = null;           // proyecto de la última cuadrícula
  let generacion = 0;           // cada abrir() la sube: solo pinta la llamada más reciente
  let trabajando = false;
  const observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { observador.unobserve(e.target); cola.push(e.target); }
    procesarCola();
  }, { rootMargin: '200px' });

  async function procesarCola() {
    if (trabajando) return;
    trabajando = true;
    try {
      while (cola.length) {
        const boton = cola.shift();
        if (!boton.isConnected) continue;
        await ponerMiniatura(boton);
      }
    } finally {
      trabajando = false;
    }
  }

  async function ponerMiniatura(boton) {
    const { tipo, nombre, clave } = boton.dataset;
    const lienzo = boton.querySelector('canvas');
    let r = hechas.get(clave);
    if (!r) {
      try {
        const m = await miniatura(await repo.archivoToma(id, tipo, nombre), lienzo.width);
        if (m.bitmap) {
          // se guarda ya reducida al tamaño del lienzo: cientos de tomas caben en poca memoria
          const reducido = new OffscreenCanvas(lienzo.width, lienzo.height);
          dibujar(reducido, m);
          m.bitmap.close();
          r = await createImageBitmap(reducido);
        } else r = { error: m.error };
      } catch (e) {
        r = { error: e.message };
      }
      hechas.set(clave, r);
    }
    if (!boton.isConnected) return;   // la cuadrícula se repintó mientras tanto
    if (r.error) boton.dataset.estado = 'sin-vista';
    else {
      lienzo.getContext('2d').drawImage(r, 0, 0);
      boton.dataset.estado = 'lista';
    }
  }

  function tarjetaToma(tipo, toma) {
    const boton = el('button', { type: 'button', className: 'miniatura',
      ariaLabel: `${toma.nombre}, ${tamañoLegible(toma.tamaño)}`,
      dataset: { tipo, nombre: toma.nombre, clave: `${id}/${tipo}/${toma.nombre}|${toma.tamaño}`, estado: 'pendiente' } },
    el('canvas', { width: 192, height: 128 }),
    el('span', { className: 'formato', textContent: formatoDe(toma.nombre) }),
    el('span', { className: 'marca', textContent: '✓' }));
    boton.setAttribute('aria-pressed', String(elegidas.has(`${tipo}/${toma.nombre}`)));
    boton.addEventListener('click', () => alternar(tipo, toma.nombre));
    return el('li', { className: 'toma' }, boton, el('span', { className: 'nombre-toma', textContent: toma.nombre, translate: false }));
  }

  function pintarTomas(p, listas) {
    if (p.id !== pintado) resultadoTomas(null);
    pintado = p.id;
    cola.length = 0;
    elegidas.clear();
    const total = TIPOS.reduce((s, t) => s + p.recuento[t.clave], 0);
    $('tomas-vacio').hidden = total > 0;
    $('tomas-ayuda').hidden = total === 0;
    const grupos = [];
    TIPOS.forEach((t, i) => {
      const lista = listas[i];
      if (!lista.length) return;
      const bytes = lista.reduce((s, x) => s + x.tamaño, 0);
      const todas = el('button', { type: 'button', className: 'enlace', textContent: tr('Elegir todas'), dataset: { todas: t.clave } });
      todas.addEventListener('click', () => {
        const todasYa = lista.every((x) => elegidas.has(`${t.clave}/${x.nombre}`));
        for (const x of lista) {
          if (todasYa) elegidas.delete(`${t.clave}/${x.nombre}`);
          else elegidas.set(`${t.clave}/${x.nombre}`, { tipo: t.clave, nombre: x.nombre });
        }
        pintarSeleccion();
      });
      grupos.push(el('details', { className: 'grupo-tomas', open: true, dataset: { tipo: t.clave } },
        el('summary', {}, el('strong', { textContent: t.nombre }),
          el('span', { className: 'cuenta', textContent: `${lista.length} · ${tamañoLegible(bytes)}` })),
        todas,
        el('ul', { className: 'rejilla-tomas' }, ...lista.map((x) => tarjetaToma(t.clave, x)))));
    });
    $('grupos-tomas').replaceChildren(...grupos);
    observador.disconnect();
    for (const b of $('grupos-tomas').querySelectorAll('.miniatura')) observador.observe(b);
    pintarSeleccion();
  }

  function resultadoTomas(texto) {
    Object.assign($('tomas-resultado'), { hidden: !texto, textContent: texto ?? '' });
  }

  function alternar(tipo, nombre) {
    resultadoTomas(null);
    const k = `${tipo}/${nombre}`;
    if (elegidas.has(k)) elegidas.delete(k);
    else elegidas.set(k, { tipo, nombre });
    pintarSeleccion();
  }

  function pintarSeleccion() {
    for (const b of document.querySelectorAll('#grupos-tomas .miniatura'))
      b.setAttribute('aria-pressed', String(elegidas.has(`${b.dataset.tipo}/${b.dataset.nombre}`)));
    for (const b of document.querySelectorAll('#grupos-tomas [data-todas]')) {
      const tipo = b.dataset.todas;
      const del = [...document.querySelectorAll(`#grupos-tomas .miniatura[data-tipo="${tipo}"]`)];
      b.textContent = del.length && del.every((m) => m.getAttribute('aria-pressed') === 'true') ? tr('Ninguna') : tr('Elegir todas');
    }
    const n = elegidas.size;
    $('barra-seleccion').hidden = n === 0;
    document.body.classList.toggle('con-seleccion', n > 0);
    $('sel-texto').textContent = tn(n, '{n} toma elegida', '{n} tomas elegidas');
    // pasar a: cada tipo, salvo si todas las elegidas ya son de ese tipo
    const tipos = new Set([...elegidas.values()].map((e) => e.tipo));
    $('sel-mover').replaceChildren(...TIPOS.map((t) => {
      const b = el('button', { type: 'button', textContent: SINGULAR[t.clave], dataset: { valor: t.clave },
        disabled: tipos.size === 1 && tipos.has(t.clave) });
      b.addEventListener('click', () => moverElegidas(t.clave));
      return b;
    }));
  }

  function porTipo() {
    const g = {};
    for (const e of elegidas.values()) (g[e.tipo] ??= []).push(e.nombre);
    return g;
  }

  async function moverElegidas(a) {
    aviso(null);
    let n = 0;
    try {
      for (const [de, nombres] of Object.entries(porTipo())) {
        if (de === a) continue;
        n += (await repo.moverTomas(id, de, a, nombres)).length;
      }
      await abrir();
      resultadoTomas(tn(n, 'Pasada 1 toma a {tipo}.', 'Pasadas {n} tomas a {tipo}.', { tipo: PLURAL[a] }));
    } catch (e) {
      await abrir();
      aviso(tr('No se pudieron pasar todas: {error}', { error: e.message }));
    }
  }

  function pedirQuitar() {
    const n = elegidas.size;
    let bytes = 0;
    $('dq-titulo').textContent = tn(n, '¿Quitar 1 toma del proyecto?', '¿Quitar {n} tomas del proyecto?');
    for (const b of document.querySelectorAll('#grupos-tomas .miniatura[aria-pressed="true"]'))
      bytes += Number(b.dataset.clave.split('|').at(-1));
    $('dq-texto').textContent = tr('Se borran de este navegador ({tamaño}); los archivos originales de tu cámara ' +
      'o tu galería no se tocan. No se puede deshacer.', { tamaño: tamañoLegible(bytes) });
    $('dq-error').hidden = true;
    $('dialogo-quitar').showModal();
    $('dialogo-quitar').querySelector('[data-cerrar]').focus();
  }

  $('dialogo-quitar').querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('dq-aceptar').disabled = true;
    try {
      const n = elegidas.size;
      for (const [tipo, nombres] of Object.entries(porTipo())) await repo.quitarTomas(id, tipo, nombres);
      $('dialogo-quitar').close('aceptar');
      await abrir();
      resultadoTomas(tn(n, 'Quitada 1 toma del proyecto.', 'Quitadas {n} tomas del proyecto.'));
    } catch (err) {
      Object.assign($('dq-error'), { hidden: false, textContent: tr('No se pudo quitar: {error}', { error: err.message }) });
    } finally {
      $('dq-aceptar').disabled = false;
    }
  });
  $('sel-quitar').addEventListener('click', pedirQuitar);
  $('sel-ninguna').addEventListener('click', () => { elegidas.clear(); pintarSeleccion(); });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && elegidas.size && !document.querySelector('dialog[open]')) { elegidas.clear(); pintarSeleccion(); }
  });
  // al salir de la vista, la barra de selección no debe quedarse encima de otras
  addEventListener('hashchange', () => {
    if (vistaActual() !== 'proyecto') { elegidas.clear(); pintarSeleccion(); }
  });

  // ── 1. Elegir o soltar ─────────────────────────────────────────────────────
  /** tipo: el del botón de calibración (E18c); null: se deduce de cada archivo. */
  async function añadirARevision(archivos, tipo = null) {
    const fotos = archivos.filter((f) => EXTENSIONES.test(f.name));
    ignorados.push(...archivos.filter((f) => !EXTENSIONES.test(f.name)).map((f) => rutaDe(f)));
    // la misma foto elegida dos veces (misma ruta y tamaño) entra una sola vez
    const ya = new Set(revision.map((r) => `${rutaDe(r.archivo)}|${r.archivo.size}`));
    const nuevas = fotos.filter((f) => !ya.has(`${rutaDe(f)}|${f.size}`));
    $('importar-resultado').hidden = true;
    if (!nuevas.length && !ignorados.length) return;
    $('revision-resumen').textContent = tn(nuevas.length, 'Leyendo 1 foto…', 'Leyendo {n} fotos…');
    $('revision').hidden = false;
    const leidas = await clasificar(nuevas);
    if (tipo) for (const r of leidas) Object.assign(r, { tipo, motivo: tr('elegido a mano') });
    revision.push(...leidas);
    pintarRevision();
  }

  // ── 2. Revisión ────────────────────────────────────────────────────────────
  function resumen() {
    const cuenta = {};
    let bytes = 0;
    for (const r of revision) { cuenta[r.tipo] = (cuenta[r.tipo] ?? 0) + 1; bytes += r.archivo.size; }
    return { cuenta, bytes };
  }

  function pintarResumen() {
    const { cuenta, bytes } = resumen();
    const partes = [];
    if (revision.length) partes.push(tn(revision.length, '1 foto · {tamaño}: {tipos}', '{n} fotos · {tamaño}: {tipos}', { tamaño: tamañoLegible(bytes), tipos: porTipos(cuenta) }));
    if (ignorados.length) partes.push(tn(ignorados.length, 'Se ignora 1 archivo que no es una foto: {nombres}', 'Se ignoran {n} archivos que no son una foto: {nombres}',
      { nombres: ignorados.slice(0, 3).join(', ') + (ignorados.length > 3 ? '…' : '') }));
    $('revision-resumen').replaceChildren(...partes.map((x, i) => el(i || !revision.length ? 'span' : 'strong', { textContent: x })));
    $('importar-ya').textContent = tn(revision.length, 'Importar 1 foto', 'Importar {n} fotos');
    $('importar-ya').disabled = !revision.length || !!importando;
    comprobarEspacio(bytes);
  }

  async function comprobarEspacio(bytes) {
    $('revision-espacio').hidden = true;
    try {
      const { quota, usage } = await navigator.storage.estimate();
      if (bytes > (quota - usage) * 0.95)
        Object.assign($('revision-espacio'), { hidden: false,
          textContent: tr('Puede que no quepan: ocupan {tamaño} y al navegador le quedan unos {libre}.',
            { tamaño: tamañoLegible(bytes), libre: tamañoLegible(quota - usage) }) });
    } catch { /* sin estimación: se intenta igual */ }
  }

  function pintarRevision() {
    $('revision').hidden = !revision.length && !ignorados.length;
    // el tipo se elige con cuatro botones y no con un <select>: el selector nativo de Android
    // es una ventana del sistema que no sigue el modo rojo
    $('revision-lista').replaceChildren(...revision.map((r, i) => {
      const grupo = el('div', { className: 'elegir-tipo', role: 'group', ariaLabel: tr('Tipo de {nombre}', { nombre: r.archivo.name }) });
      grupo.setAttribute('role', 'group');
      const marcar = () => {
        for (const b of grupo.children) b.setAttribute('aria-pressed', String(b.dataset.valor === r.tipo));
        li.dataset.tipo = r.tipo;
      };
      for (const t of TIPOS) {
        const b = el('button', { type: 'button', textContent: SINGULAR[t.clave], dataset: { valor: t.clave } });
        b.addEventListener('click', () => {
          if (r.tipo === t.clave) return;
          r.tipo = t.clave;
          r.motivo = tr('elegido a mano');
          li.querySelector('.motivo').textContent = r.motivo;
          marcar();
          pintarResumen();
        });
        grupo.append(b);
      }
      const li = el('li', { dataset: { tipo: r.tipo, indice: String(i) } },
        el('div', { className: 'archivo' },
          el('span', { className: 'nombre-archivo', textContent: rutaDe(r.archivo), translate: false }),
          el('small', {}, el('span', { className: 'motivo', textContent: r.motivo }), ` · ${tamañoLegible(r.archivo.size)}`)),
        grupo);
      marcar();
      return li;
    }));
    pintarResumen();
  }

  // ── 3. Copiar ──────────────────────────────────────────────────────────────
  async function importar() {
    const proyecto = id;
    const nombreProyecto = $('proyecto-nombre').textContent;
    importando = new AbortController();
    const total = revision.length;
    let hechos = 0;
    const res = { añadidas: 0, repetidas: 0, porTipo: {} };
    let error = null, cancelado = false;
    $('revision').hidden = true;
    $('importando').hidden = false;
    $('importar').disabled = true;
    for (const b of $('calibracion').querySelectorAll('button')) b.disabled = true;
    $('importar-resultado').hidden = true;
    aviso(null);
    const pintar = (nombre) => {
      $('barra-importar').style.width = `${Math.round((hechos / total) * 100)}%`;
      $('texto-importar').textContent = tr('Copiando a «{proyecto}»: {hechos} de {total}', { proyecto: nombreProyecto, hechos, total }) +
        (nombre ? ` · ${nombre}` : '');
    };
    pintar();
    try {
      for (const t of TIPOS) {
        const archivos = revision.filter((r) => r.tipo === t.clave).map((r) => r.archivo);
        if (!archivos.length) continue;
        const base = hechos;
        const r = await repo.añadirTomas(proyecto, t.clave, archivos, {
          señal: importando.signal,
          alProgreso: (h, _, nombre) => { hechos = base + h; pintar(nombre); },
        });
        res.añadidas += r.añadidas.length;
        res.repetidas += r.repetidas.length;
        if (r.añadidas.length) res.porTipo[t.clave] = r.añadidas.length;
        if (r.cancelado) { cancelado = true; break; }
      }
    } catch (e) {
      error = e;
    } finally {
      importando = null;
      $('importando').hidden = true;
      $('importar').disabled = false;
      for (const b of $('calibracion').querySelectorAll('button')) b.disabled = false;
    }
    const frases = [];
    const copiadas = { a: res.añadidas, n: total };
    if (cancelado) frases.push(tr('Importación cancelada: se copiaron {a} de {n}.', copiadas));
    else if (error) frases.push(tr('Se copiaron {a} de {n}.', copiadas));
    else if (!res.añadidas) frases.push(tr('Importadas 0 fotos.'));
    else frases.push(tn(res.añadidas, 'Importada 1 foto ({tipos}).', 'Importadas {n} fotos ({tipos}).', { tipos: porTipos(res.porTipo) }));
    if (res.repetidas) frases.push(tn(res.repetidas, '1 ya estaba y se saltó.', '{n} ya estaban y se saltaron.'));
    Object.assign($('importar-resultado'), { hidden: false, textContent: frases.join(' ') });
    revision = [];
    ignorados = [];
    pintarRevision();
    if (vistaActual() === 'proyecto' && parametroVista() === proyecto) await abrir();
    // después de abrir(), que borra los avisos
    if (error) {
      const ayuda = ayudaFallo({ mensaje: `${error.name} ${error.message}` });
      // con la causa reconocida, el mensaje del navegador (en inglés) sobra
      aviso(ayuda ? tr('No se pudo copiar. {ayuda}', { ayuda }) : tr('No se pudo copiar: {error}', { error: error.message }));
      anotarFallo('importar', `${error.name}: ${error.message}`);
    }
  }

  // ── Enlaces ────────────────────────────────────────────────────────────────
  $('importar').addEventListener('change', (e) => {
    const f = [...e.target.files];
    e.target.value = '';
    añadirARevision(f);
  });
  $('ir-calibracion').addEventListener('click', () => {
    $('calibracion').scrollIntoView({ block: 'center' });
    $('calibracion').querySelector('button').focus({ preventScroll: true });
  });
  // fotos de calibración (E18c): el botón ya dice de qué tipo son
  $('calibracion').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tipo]');
    if (!b) return;
    $('importar-tipo').dataset.tipo = b.dataset.tipo;
    $('importar-tipo').click();
  });
  $('importar-tipo').addEventListener('change', (e) => {
    añadirARevision([...e.target.files], e.target.dataset.tipo);
    e.target.value = '';
  });
  const zona = $('zona-importar');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
  zona.addEventListener('drop', async (e) => {
    e.preventDefault();
    zona.classList.remove('encima');
    if (!importando) añadirARevision(await archivosSoltados(e.dataTransfer));
  });
  $('importar-ya').addEventListener('click', importar);
  $('revision-descartar').addEventListener('click', () => { revision = []; ignorados = []; pintarRevision(); });
  $('importar-cancelar').addEventListener('click', () => importando?.abort());

  alAbrir('proyecto', abrir);
  if (vistaActual() === 'proyecto') abrir();
}
