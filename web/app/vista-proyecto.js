// vista-proyecto.js — un proyecto: sus tomas por tipo e importar fotos (E4; E5 añade las
// miniaturas y la gestión de tomas).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Importar en tres pasos:
//   1. elegir o soltar fotos (o carpetas: se entra en ellas); cada tanda se suma a la revisión
//   2. revisión: cada foto con el tipo que propone clasificar.js y por qué; se puede cambiar
//   3. copiar al proyecto con progreso y Cancelar; las que ya estaban se saltan
import { Proyectos, TIPOS, EXTENSIONES } from './proyectos.js';
import { clasificar, archivosSoltados, rutaDe } from './clasificar.js';
import { alAbrir, vistaActual, parametroVista } from './vistas.js';
import { tamañoLegible } from './vista-proyectos.js';

const $ = (id) => document.getElementById(id);
const PLURAL = { lights: 'luz', darks: 'oscuras', flats: 'planas', biases: 'bias' };
const SINGULAR = { lights: 'luz', darks: 'oscura', flats: 'plana', biases: 'bias' };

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
    aviso(null);
    try {
      const p = await repo.obtener(id);
      $('proyecto-nombre').textContent = p.nombre;
      $('proyecto-tipos').replaceChildren(...TIPOS.map((t) => el('li',
        { dataset: { tipo: t.clave, vacio: String(!p.recuento[t.clave]) } },
        el('strong', { textContent: String(p.recuento[t.clave]) }), ` ${PLURAL[t.clave]}`)));
      $('t-importar').closest('section').hidden = false;
      document.title = `Siril · ${p.nombre}`;
    } catch (e) {
      $('proyecto-nombre').textContent = 'Proyecto no encontrado';
      $('proyecto-tipos').replaceChildren();
      $('t-importar').closest('section').hidden = true;
      aviso(e.codigo === 'no-existe' ? 'Ese proyecto ya no existe. Vuelve a la lista de proyectos.' : `No se pudo abrir: ${e.message}`);
    }
    $('proyecto-tipos').dataset.listo = 'si';
  }

  // ── 1. Elegir o soltar ─────────────────────────────────────────────────────
  async function añadirARevision(archivos) {
    const fotos = archivos.filter((f) => EXTENSIONES.test(f.name));
    ignorados.push(...archivos.filter((f) => !EXTENSIONES.test(f.name)).map((f) => rutaDe(f)));
    // la misma foto elegida dos veces (misma ruta y tamaño) entra una sola vez
    const ya = new Set(revision.map((r) => `${rutaDe(r.archivo)}|${r.archivo.size}`));
    const nuevas = fotos.filter((f) => !ya.has(`${rutaDe(f)}|${f.size}`));
    $('importar-resultado').hidden = true;
    if (!nuevas.length && !ignorados.length) return;
    $('revision-resumen').textContent = `Leyendo ${nuevas.length} fotos…`;
    $('revision').hidden = false;
    revision.push(...await clasificar(nuevas));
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
    if (revision.length) partes.push(`${revision.length} ${revision.length === 1 ? 'foto' : 'fotos'} · ${tamañoLegible(bytes)}: ${porTipos(cuenta)}`);
    if (ignorados.length) partes.push(`${ignorados.length === 1 ? 'Se ignora 1 archivo que no es' : `Se ignoran ${ignorados.length} archivos que no son`} una foto: ${ignorados.slice(0, 3).join(', ')}${ignorados.length > 3 ? '…' : ''}`);
    $('revision-resumen').replaceChildren(...partes.map((t, i) => el(i || !revision.length ? 'span' : 'strong', { textContent: t })));
    $('importar-ya').textContent = `Importar ${revision.length} ${revision.length === 1 ? 'foto' : 'fotos'}`;
    $('importar-ya').disabled = !revision.length || !!importando;
    comprobarEspacio(bytes);
  }

  async function comprobarEspacio(bytes) {
    $('revision-espacio').hidden = true;
    try {
      const { quota, usage } = await navigator.storage.estimate();
      if (bytes > (quota - usage) * 0.95)
        Object.assign($('revision-espacio'), { hidden: false,
          textContent: `Puede que no quepan: ocupan ${tamañoLegible(bytes)} y al navegador le quedan unos ${tamañoLegible(quota - usage)}.` });
    } catch { /* sin estimación: se intenta igual */ }
  }

  function pintarRevision() {
    $('revision').hidden = !revision.length && !ignorados.length;
    // el tipo se elige con cuatro botones y no con un <select>: el selector nativo de Android
    // es una ventana del sistema que no sigue el modo rojo
    $('revision-lista').replaceChildren(...revision.map((r, i) => {
      const grupo = el('div', { className: 'elegir-tipo', role: 'group', ariaLabel: `Tipo de ${r.archivo.name}` });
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
          r.motivo = 'elegido a mano';
          li.querySelector('.motivo').textContent = r.motivo;
          marcar();
          pintarResumen();
        });
        grupo.append(b);
      }
      const li = el('li', { dataset: { tipo: r.tipo, indice: String(i) } },
        el('div', { className: 'archivo' },
          el('span', { className: 'nombre-archivo', textContent: rutaDe(r.archivo) }),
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
    $('importar-resultado').hidden = true;
    aviso(null);
    const pintar = (nombre) => {
      $('barra-importar').style.width = `${Math.round((hechos / total) * 100)}%`;
      $('texto-importar').textContent = `Copiando a «${nombreProyecto}»: ${hechos} de ${total}${nombre ? ` · ${nombre}` : ''}`;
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
    }
    const frases = [];
    if (cancelado) frases.push(`Importación cancelada: se copiaron ${res.añadidas} de ${total}.`);
    else if (error) frases.push(`Se copiaron ${res.añadidas} de ${total}.`);
    else frases.push(`${res.añadidas === 1 ? 'Importada 1 foto' : `Importadas ${res.añadidas} fotos`}${res.añadidas ? ` (${porTipos(res.porTipo)})` : ''}.`);
    if (res.repetidas) frases.push(`${res.repetidas === 1 ? '1 ya estaba y se saltó' : `${res.repetidas} ya estaban y se saltaron`}.`);
    Object.assign($('importar-resultado'), { hidden: false, textContent: frases.join(' ') });
    if (error) aviso(/quota/i.test(`${error.name} ${error.message}`)
      ? 'El navegador no deja guardar más: falta espacio. Borra proyectos que no uses o libera espacio en el teléfono.'
      : `No se pudo copiar: ${error.message}`);
    revision = [];
    ignorados = [];
    pintarRevision();
    if (vistaActual() === 'proyecto' && parametroVista() === proyecto) await abrir();
  }

  // ── Enlaces ────────────────────────────────────────────────────────────────
  $('importar').addEventListener('change', (e) => {
    const f = [...e.target.files];
    e.target.value = '';
    añadirARevision(f);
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
