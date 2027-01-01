// vista-copia.js — «Guardar copia» de un proyecto y «Abrir una copia» (E18d; copia.js hace el trabajo).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Un solo diálogo para las dos cosas. Cerrarlo (Cancelar, Escape o el gesto de atrás) cancela lo que
// esté en marcha: al guardar no queda nada y, al abrir, se borra lo copiado.
// Guardar ocupa el motor: un procesado a la vez cambiaría los archivos mientras se leen.
import { medirCopia, hacerCopia, abrirCopia, restaurarCopia, ErrorCopia } from './copia.js';
import { Proyectos } from './proyectos.js';
import { tamañoLegible } from './vista-proyectos.js';
import { nombreDescarga } from './vista-procesar.js';
import { ocupar, soltar, ocupadoPor } from './motor-compartido.js';
import { parametroVista, vistaActual } from './vistas.js';
import { APP } from './nombre.js';
import { t, tn, locale } from './idioma.js';

const $ = (id) => document.getElementById(id);

export function iniciarCopia(almacen, { alRestaurar } = {}) {
  const repo = new Proyectos(almacen);
  const dialogo = $('dialogo-copia');
  let turno = 0;            // cada apertura del diálogo; lo que llegue de otra se ignora
  let control = null;       // AbortController de lo que está en marcha
  let accion = null;        // lo que hace el botón principal
  const dueño = { nombre: '', registro() {}, progreso() {} };

  function pintar({ titulo, textos = [], error = null, boton = null, cerrar = t('Cancelar'), marcha = false }) {
    if (titulo) $('dc-titulo').textContent = titulo;
    $('dc-textos').replaceChildren(...textos.map((x) => Object.assign(document.createElement('p'), { textContent: x })));
    $('dc-error').hidden = !error;
    $('dc-error').textContent = error ?? '';
    $('dc-progreso').hidden = !marcha;
    $('dc-aceptar').hidden = !boton;
    $('dc-aceptar').textContent = boton ?? '';
    $('dc-cerrar').textContent = cerrar;
  }

  function progreso({ hechos, total, bytes, totalBytes }) {
    $('dc-barra').style.width = `${Math.round((bytes / Math.max(1, totalBytes)) * 100)}%`;
    $('dc-texto').textContent = t('{hechos} de {total} archivos · {bytes} de {tamaño}',
      { hechos, total, bytes: tamañoLegible(bytes), tamaño: tamañoLegible(totalBytes) });
  }

  function abrirDialogo() {
    accion = null;
    if (!dialogo.open) dialogo.showModal();
    return ++turno;
  }
  dialogo.addEventListener('close', () => { turno++; control?.abort(); control = null; accion = null; });
  $('dc-aceptar').addEventListener('click', () => accion?.());

  const mensaje = (e) => (e instanceof ErrorCopia ? e.message
    : e?.name === 'QuotaExceededError' ? t('No hay espacio para la copia. Libera sitio en el dispositivo o borra proyectos viejos.')
      : t('No se pudo terminar: {error}', { error: e?.message ?? String(e) }));

  // ── guardar ────────────────────────────────────────────────────────────────
  async function guardar(id) {
    const mio = abrirDialogo();
    const titulo = t('Guardar copia');
    pintar({ titulo, textos: [t('Mirando el proyecto…')] });
    try {
      const ficha = await repo.obtener(id);
      const m = await medirCopia(almacen, repo, id);
      if (mio !== turno) return;
      accion = () => prepararCopia(mio, id, ficha);
      pintar({ titulo, boton: t('Guardar'), textos: [
        t('Un archivo con las fotos, el resultado y las ediciones de «{nombre}»: {tamaño}.', { nombre: ficha.nombre, tamaño: tamañoLegible(m.bytes) }),
        t('Va a la carpeta Descargas. Para no perderlo con el móvil, cópialo también a un ordenador o a la nube.'),
      ] });
    } catch (e) {
      if (mio === turno) pintar({ titulo, error: mensaje(e), cerrar: t('Cerrar') });
    }
  }

  async function prepararCopia(mio, id, ficha) {
    accion = null;
    const titulo = t('Guardar copia');
    dueño.nombre = t('guardando una copia de «{nombre}»', { nombre: ficha.nombre });
    if (!ocupar(dueño)) {
      accion = () => prepararCopia(mio, id, ficha);
      pintar({ titulo, boton: t('Guardar'), error: t('El motor está ocupado: {quien}. Espera a que termine.', { quien: ocupadoPor()?.nombre ?? '' }) });
      return;
    }
    const c = control = new AbortController();
    progreso({ hechos: 0, total: 0, bytes: 0, totalBytes: 0 });
    pintar({ titulo, marcha: true, textos: [t('Preparando la copia…')] });
    try {
      const { blob } = await hacerCopia(almacen, repo, id, { señal: c.signal, alProgreso: (p) => { if (mio === turno) progreso(p); } });
      if (mio !== turno) return;
      const hoy = new Date();
      const dia = [hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
      const nombre = nombreDescarga(`${ficha.nombre} - ${APP} ${dia}`, 'zip');
      const bajar = () => {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nombre });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      };
      accion = bajar;
      pintar({ titulo, boton: t('Descargar otra vez'), cerrar: t('Cerrar'), textos: [
        t('Copia lista: {archivo} ({tamaño}).', { archivo: nombre, tamaño: tamañoLegible(blob.size) }),
        t('El navegador la está guardando en Descargas. No cierres la página hasta que termine la descarga.'),
      ] });
      bajar();
    } catch (e) {
      if (mio !== turno) return;
      accion = () => prepararCopia(mio, id, ficha);
      pintar({ titulo, error: mensaje(e), boton: t('Reintentar'), cerrar: t('Cerrar') });
    } finally {
      soltar(dueño);
      if (control === c) control = null;
    }
  }

  // ── abrir ──────────────────────────────────────────────────────────────────
  async function elegir(archivo) {
    const mio = abrirDialogo();
    const titulo = t('Abrir una copia');
    pintar({ titulo, textos: [t('Leyendo la copia…')] });
    try {
      const copia = await abrirCopia(archivo);
      const nombre = await repo.nombreDeCopia(copia.ficha.nombre);
      const libre = await navigator.storage?.estimate?.().then(({ quota, usage }) => quota - usage, () => null) ?? null;
      if (mio !== turno) return;
      const fecha = new Date(copia.ficha.modificado);
      const textos = [tn(copia.fotos, '«{nombre}»: 1 foto, {tamaño}.', '«{nombre}»: {n} fotos, {tamaño}.', { nombre: copia.ficha.nombre, tamaño: tamañoLegible(copia.bytes) })];
      if (!Number.isNaN(fecha.getTime()))
        textos.push(t('Última modificación: {fecha}.', { fecha: new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(fecha) }));
      if (nombre !== copia.ficha.nombre) textos.push(t('Ya hay un proyecto con ese nombre: este se llamará «{nombre}». El otro no se toca.', { nombre }));
      if (libre !== null && copia.bytes > libre * 0.95)
        textos.push(t('Puede que no quepa: al navegador le quedan unos {libre}.', { libre: tamañoLegible(libre) }));
      accion = () => restaurar(mio, copia);
      pintar({ titulo, textos, boton: t('Abrir') });
    } catch (e) {
      if (mio === turno) pintar({ titulo, error: mensaje(e), cerrar: t('Cerrar') });
    }
  }

  async function restaurar(mio, copia) {
    accion = null;
    const titulo = t('Abrir una copia');
    const c = control = new AbortController();
    progreso({ hechos: 0, total: copia.archivos, bytes: 0, totalBytes: copia.bytes });
    pintar({ titulo, marcha: true, textos: [t('Copiando el proyecto a este navegador…')] });
    try {
      const p = await restaurarCopia(almacen, repo, copia, { señal: c.signal, alProgreso: (x) => { if (mio === turno) progreso(x); } });
      almacen.persistir?.();
      if (mio === turno) dialogo.close('aceptar');
      await alRestaurar?.(p);
    } catch (e) {
      if (mio === turno) pintar({ titulo, error: mensaje(e), cerrar: t('Cerrar') });
    } finally {
      if (control === c) control = null;
    }
  }

  $('guardar-copia').addEventListener('click', () => { if (vistaActual() === 'proyecto') guardar(parametroVista()); });
  $('abrir-copia').addEventListener('click', () => $('archivo-copia').click());
  $('archivo-copia').addEventListener('change', (e) => {
    const [f] = e.target.files;
    e.target.value = '';
    if (f) elegir(f);
  });
}
