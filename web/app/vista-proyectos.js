// vista-proyectos.js — pantalla de proyectos (E3): lista, crear, renombrar y borrar.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Trabaja solo con el repositorio de proyectos.js y no con el motor, así que funciona
// mientras el motor todavía carga. Las copias de seguridad están en vista-copia.js (E18d).
import { Proyectos, TIPOS, ErrorProyecto } from './proyectos.js';
import { alAbrir, vistaActual } from './vistas.js';
import { t, tn, locale } from './idioma.js';

const $ = (id) => document.getElementById(id);
const FECHA = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const NUMERO = new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 });
const ICONO_EDITAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17.3V20h2.7l8-8L12 9.3l-8 8Zm12.7-7.4 1.9-1.9a1 1 0 0 0 0-1.4l-1.2-1.2a1 1 0 0 0-1.4 0l-1.9 1.9 2.6 2.6Z"/></svg>';
const ICONO_BORRAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm4 2v8h1.5v-8H10Zm2.5 0v8H14v-8h-1.5Z"/></svg>';

export function tamañoLegible(bytes) {
  if (bytes < 1e6) return `${NUMERO.format(Math.max(bytes, 0) / 1e3)} kB`;
  if (bytes < 1e9) return `${NUMERO.format(bytes / 1e6)} MB`;
  return `${NUMERO.format(bytes / 1e9)} GB`;
}

const PLURAL = { lights: t('luz'), darks: t('oscuras'), flats: t('planas'), biases: t('bias') };

/** "20 luz · 10 oscuras" (solo los tipos con tomas) o "Sin tomas todavía". */
export function textoRecuento(recuento) {
  const partes = TIPOS.filter((x) => recuento[x.clave] > 0)
    .map((x) => `${recuento[x.clave]} ${PLURAL[x.clave]}`);
  return partes.length ? partes.join(' · ') : t('Sin tomas todavía');
}

function el(etiqueta, { dataset, ariaLabel, ...props } = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  Object.assign(e.dataset, dataset ?? {});
  if (ariaLabel) e.setAttribute('aria-label', ariaLabel);
  e.append(...hijos);
  return e;
}

export function iniciarProyectos(almacen) {
  const repo = new Proyectos(almacen);
  let pedidaPersistencia = false;
  let enCurso = null;  // {modo: 'crear'|'renombrar', id?} del diálogo de nombre
  let aBorrar = null;  // proyecto del diálogo de borrar

  $('proyectos-memoria').hidden = almacen.tipo !== 'memoria';

  function aviso(texto) {
    $('aviso-proyectos').hidden = !texto;
    $('aviso-proyectos').textContent = texto ?? '';
  }

  function tarjeta(p) {
    // el nombre abre el proyecto; con su ::after, toda la tarjeta (salvo los botones)
    const nombre = p.dañado ? el('strong', { className: 'nombre-proyecto', textContent: p.nombre, translate: false })
      : el('a', { className: 'nombre-proyecto abrir', textContent: p.nombre, translate: false, href: `#/proyecto/${encodeURIComponent(p.id)}` });
    const info = el('div', { className: 'info-proyecto' }, nombre);
    if (p.dañado) {
      info.append(el('span', { className: 'chip', textContent: t('Dañado'), dataset: { estado: 'error' } }),
        el('span', { className: 'nota', textContent: t('No se pudo leer su ficha. Puedes borrarlo.') }));
    } else {
      info.append(el('span', { className: 'recuento', textContent: textoRecuento(p.recuento) }),
        el('span', { className: 'fecha', textContent: t('Modificado {fecha}', { fecha: FECHA.format(new Date(p.modificado)) }) }));
    }
    const acciones = el('div', { className: 'acciones-proyecto' });
    if (!p.dañado) {
      const b = el('button', { type: 'button', className: 'icono', innerHTML: ICONO_EDITAR,
        title: t('Renombrar'), ariaLabel: t('Renombrar «{nombre}»', { nombre: p.nombre }), dataset: { accion: 'renombrar' } });
      b.addEventListener('click', () => abrirNombre('renombrar', p));
      acciones.append(b);
    }
    const b = el('button', { type: 'button', className: 'icono', innerHTML: ICONO_BORRAR,
      title: t('Borrar'), ariaLabel: t('Borrar «{nombre}»', { nombre: p.nombre }), dataset: { accion: 'borrar' } });
    b.addEventListener('click', () => abrirBorrar(p));
    acciones.append(b);
    return el('li', { className: 'proyecto', dataset: { id: p.id } }, info, acciones);
  }

  async function refrescar() {
    try {
      const lista = await repo.listar();
      $('lista-proyectos').replaceChildren(...lista.map(tarjeta));
      $('proyectos-vacio').hidden = lista.length > 0;
      $('lista-proyectos').dataset.listo = 'si';  // para las pruebas: ya se pintó
    } catch (e) {
      aviso(t('No se pudieron leer los proyectos: {error}', { error: e.message }));
    }
  }

  // ── Crear y renombrar ────────────────────────────────────────────────────
  function errorNombre(texto) {
    $('dn-error').hidden = !texto;
    $('dn-error').textContent = texto ?? '';
    $('dn-nombre').setAttribute('aria-invalid', String(!!texto));
  }

  function abrirNombre(modo, p) {
    enCurso = { modo, id: p?.id };
    $('dn-titulo').textContent = t(modo === 'crear' ? 'Nuevo proyecto' : 'Renombrar proyecto');
    $('dn-aceptar').textContent = t(modo === 'crear' ? 'Crear' : 'Guardar');
    $('dn-nombre').value = p?.nombre ?? '';
    errorNombre(null);
    $('dialogo-nombre').showModal();
    $('dn-nombre').select();
  }

  $('dialogo-nombre').querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const boton = $('dn-aceptar');
    boton.disabled = true;
    try {
      const nombre = $('dn-nombre').value;
      const p = enCurso.modo === 'crear' ? await repo.crear(nombre) : await repo.renombrar(enCurso.id, nombre);
      $('dialogo-nombre').close('aceptar');
      aviso(null);
      await refrescar();
      document.querySelector(`.proyecto[data-id="${CSS.escape(p.id)}"]`)?.classList.add('recien');
      // con el primer proyecto, se pide que el navegador no borre los datos si le falta sitio
      if (!pedidaPersistencia && enCurso.modo === 'crear') {
        pedidaPersistencia = true;
        almacen.persistir?.();
      }
    } catch (err) {
      errorNombre(err instanceof ErrorProyecto ? err.message : t('No se pudo guardar: {error}', { error: err.message }));
      $('dn-nombre').focus();
    } finally {
      boton.disabled = false;
    }
  });
  $('dn-nombre').addEventListener('input', () => errorNombre(null));

  // ── Borrar ───────────────────────────────────────────────────────────────
  async function abrirBorrar(p) {
    aBorrar = p;
    $('db-error').hidden = true;
    $('db-titulo').textContent = t('¿Borrar «{nombre}»?', { nombre: p.nombre });
    let bytes = 0, tomas = 0;
    for (const x of TIPOS) {
      const l = await repo.tomas(p.id, x.clave).catch(() => []);
      tomas += l.length;
      bytes += l.reduce((s, x) => s + x.tamaño, 0);
    }
    $('db-texto').textContent = tomas
      ? tn(tomas, 'Se borrará su toma ({tamaño}) de este navegador. No se puede deshacer.',
        'Se borrarán sus {n} tomas ({tamaño}) de este navegador. No se puede deshacer.', { tamaño: tamañoLegible(bytes) })
      : t('El proyecto no tiene tomas. No se puede deshacer.');
    $('dialogo-borrar').showModal();
    $('dialogo-borrar').querySelector('button[value="cancelar"]').focus();  // lo seguro, a mano
  }

  $('dialogo-borrar').querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('db-aceptar').disabled = true;
    try {
      await repo.borrar(aBorrar.id);
      $('dialogo-borrar').close('aceptar');
      await refrescar();
    } catch (err) {
      $('db-error').hidden = false;
      $('db-error').textContent = t('No se pudo borrar: {error}', { error: err.message });
    } finally {
      $('db-aceptar').disabled = false;
    }
  });

  for (const b of document.querySelectorAll('dialog [data-cerrar]'))
    b.addEventListener('click', () => b.closest('dialog').close('cancelar'));
  $('nuevo-proyecto').addEventListener('click', () => abrirNombre('crear'));
  alAbrir('proyectos', () => { $('copia-resultado').hidden = true; return refrescar(); });
  if (vistaActual() === 'proyectos') refrescar();
  /** Un proyecto que acaba de salir de una copia (E18d): se ve en la lista, marcado. */
  async function alRestaurar(p) {
    await refrescar();
    document.querySelector(`.proyecto[data-id="${CSS.escape(p.id)}"]`)?.classList.add('recien');
    Object.assign($('copia-resultado'), { hidden: false, textContent: t('Copia abierta: «{nombre}» ya está en la lista.', { nombre: p.nombre }) });
  }
  return { repo, refrescar, alRestaurar };
}
