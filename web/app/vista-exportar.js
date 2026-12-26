// vista-exportar.js — exportar y compartir el resultado (E12).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/exportar/<id>. Se elige la imagen (editada o lineal), el formato (JPG, PNG, TIFF, FITS) y sus
// opciones; «Preparar archivo» lo escribe Siril (comandos de exportar.js) como exportar.<ext> en
// la carpeta del proyecto, y después se descarga o se comparte (Web Share: el menú de compartir
// de Android) leyéndolo de OPFS, sin copiarlo en memoria.
//   - Son dos pasos porque el navegador solo abre el menú de compartir justo después de un
//     toque, y preparar un TIFF de 50 MP tarda.
//   - Si se cambia una opción, el archivo preparado deja de valer y se vuelve a preparar.
//   - La galería del sistema llegará con la app (etapa D).
import { APP } from './nombre.js';
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { FORMATOS, TAMANOS, exportacionPorDefecto, comandosExportar, origenReal, seEstira, tamanoSalida,
  nombreExportado, tamanoArchivo } from './exportar.js';
import { resumirEdicion } from './edicion.js';
import { cabeceraFits } from './clasificar.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { nombreDescarga } from './vista-procesar.js';
import { pintarFallo } from './errores.js';
import { t } from './idioma.js';

export function iniciarExportar(almacen) {
  const $ = (x) => document.getElementById(x);
  const repo = new Proyectos(almacen);
  let id = null;
  let ficha = null;
  let generacion = 0;
  let opciones = exportacionPorDefecto();
  let hayEditado = false;
  let dims = { editado: null, lineal: null };   // [ancho, alto] de editado.fit y resultado.fit
  let resumen = null;        // de la edición aplicada (edicion.json)
  let preparando = false;
  let listo = null;          // {archivo: File, nombre, mime, dim, opciones (JSON)} del último preparado
  let error = null;          // {titulo, detalle}
  let nPreparados = 0;       // para las pruebas
  const dueño = { nombre: '', registro: () => {}, progreso: () => {} };
  const carpeta = () => `/opfs/proyectos/${id}`;
  const visible = () => vistaActual() === 'exportar';
  const dimOrigen = () => dims[origenReal(opciones, hayEditado)];

  // ── pintar ────────────────────────────────────────────────────────────────
  function pintar() {
    const f = FORMATOS[opciones.formato];
    const real = origenReal(opciones, hayEditado);
    for (const b of document.querySelectorAll('[data-vista="exportar"] button[data-opcion]'))
      b.setAttribute('aria-pressed', String(String(opciones[b.dataset.opcion]) === b.dataset.valor));
    $('exportar-origen-grupo').hidden = !hayEditado;
    $('exportar-origen').textContent = !hayEditado
      ? t('Este proyecto no está editado: se exporta el resultado con el estirado automático, como en el visor (en FITS, lineal). Para elegir el estirado, edítalo antes.')
      : real === 'editado'
        ? (resumen ? t('La imagen editada ({pasos}).', { pasos: resumen.corto }) : t('La imagen editada.'))
        : opciones.formato === 'fit'
          ? t('El resultado del apilado sin estirar, para seguir procesando en otro programa.')
          : t('El resultado del apilado; en este formato se le aplica el estirado automático para que se vea.');
    $('exportar-ir-editar').hidden = hayEditado;
    $('exportar-formato-texto').textContent = f.texto;
    $('exportar-opciones-jpg').hidden = opciones.formato !== 'jpg';
    $('exportar-opciones-tif').hidden = opciones.formato !== 'tif';
    $('exportar-calidad').value = String(opciones.calidad);
    $('exportar-calidad-valor').textContent = String(opciones.calidad);
    $('exportar-comprimir').checked = opciones.comprimir;
    const dim = dimOrigen();
    const salida = tamanoSalida(opciones, dim);
    for (const b of document.querySelectorAll('#exportar-tamano button')) {
      const max = TAMANOS[b.dataset.valor];
      // reducir a más de lo que mide no sirve
      b.disabled = Boolean(max && dim && Math.max(...dim) <= max);
    }
    $('exportar-medidas').textContent = salida ? `${salida[0]}×${salida[1]} px` : '';
    let comandos;
    try { comandos = comandosExportar(opciones, hayEditado, dim).join('\n'); } catch (e) { comandos = e.message; }
    $('exportar-comandos').textContent = comandos;

    const motor = motorActual();
    const otro = ocupadoPor();
    let motivo = null;
    if (!motor) motivo = t('Esperando a que arranque el motor de Siril…');
    else if (motor.almacenamiento !== 'opfs') motivo = t('Exportar necesita el disco del navegador (OPFS), y este navegador no lo permite (¿navegación privada?).');
    else if (otro && otro !== dueño) motivo = t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre });
    $('exportar-ocupado').hidden = !motivo;
    $('exportar-ocupado').textContent = motivo ?? '';
    $('exportar-preparar').disabled = preparando || Boolean(motivo);
    $('exportar-preparar').textContent = preparando ? t('Preparando…') : t('Preparar archivo');

    $('exportar-error').hidden = !error;
    if (error) {
      pintarFallo('exportar', error, { almacenamiento: motorActual()?.almacenamiento });
    }
    const vigente = listo && listo.opciones === JSON.stringify(opciones);
    $('exportar-listo').hidden = !vigente;
    $('exportar-listo').dataset.preparados = String(nPreparados);
    if (vigente) {
      $('exportar-listo-nombre').textContent = listo.nombre;
      $('exportar-listo-datos').textContent = [listo.dim ? `${listo.dim[0]}×${listo.dim[1]} px` : null,
        tamanoArchivo(listo.archivo.size)].filter(Boolean).join(' · ');
      const compartible = puedeCompartir(listo);
      $('exportar-compartir').hidden = !navigator.share;
      $('exportar-compartir').disabled = !compartible;
      $('exportar-nota-compartir').hidden = compartible;
      $('exportar-nota-compartir').textContent = !navigator.share
        ? t('Este navegador no tiene menú de compartir: descárgalo y compártelo desde la carpeta de descargas.')
        : t('El navegador no deja compartir archivos {formato}: descárgalo y compártelo desde la carpeta de descargas.',
          { formato: FORMATOS[JSON.parse(listo.opciones).formato].nombre });
    }
  }

  function archivoCompartir(l) {
    return new File([l.archivo], l.nombre, { type: l.mime });
  }
  function puedeCompartir(l) {
    if (!navigator.share || !navigator.canShare) return false;
    try { return navigator.canShare({ files: [archivoCompartir(l)] }); } catch { return false; }
  }

  // ── motor ─────────────────────────────────────────────────────────────────
  async function ejecutar(motor, linea) {
    const r = await motor.ejecutar(linea);
    if (r.estado !== 'ok') {
      const reg = r.registro ?? [];
      const rojas = reg.filter((x) => x.color === 'red' || x.color === 'rojo').map((x) => x.texto);
      const e = new Error(t('Siril no pudo ejecutar «{linea}»', { linea }));
      e.detalle = (rojas.length ? rojas : reg.slice(-6).map((x) => x.texto)).slice(-6).join('\n');
      throw e;
    }
    return r;
  }

  async function preparar() {
    const motor = motorActual();
    if (!motor || motor.almacenamiento !== 'opfs' || preparando) return;
    let comandos;
    const o = { ...opciones };
    try { comandos = comandosExportar(o, hayEditado, dimOrigen()); } catch (e) { error = { titulo: e.message, detalle: '' }; pintar(); return; }
    dueño.nombre = t('exportando «{nombre}»', { nombre: ficha?.nombre ?? '' });
    if (!ocupar(dueño)) { pintar(); return; }
    preparando = true;
    error = null;
    listo = null;
    pintar();
    const gen = generacion;
    const f = FORMATOS[o.formato];
    try {
      // el de antes, si era de otro formato, ya no sirve: que no ocupe sitio. Se borra con el
      // motor, no con el almacén: el sistema de archivos del motor guarda lo que hay en OPFS y,
      // borrado por fuera, después no podría volver a crear ese archivo
      for (const g of Object.values(FORMATOS)) {
        if (g !== f) await motor.borrar(`${carpeta()}/exportar.${g.ext}`).catch(() => {});
      }
      await ejecutar(motor, `cd ${carpeta()}`);
      for (const c of comandos) await ejecutar(motor, c);
      await ejecutar(motor, 'close');
      const archivo = await almacen.archivo(`proyectos/${id}/exportar.${f.ext}`);
      if (gen !== generacion) return;
      listo = { archivo, nombre: nombreDescarga(nombreExportado(ficha?.nombre, o, hayEditado, dimOrigen()), f.ext),
        mime: f.mime, dim: tamanoSalida(o, dimOrigen()), opciones: JSON.stringify(o) };
      nPreparados++;
    } catch (e) {
      error = { titulo: t('No se pudo preparar el archivo: {error}.', { error: e.message }), detalle: e.detalle ?? '' };
    } finally {
      preparando = false;
      soltar(dueño);
      if (gen === generacion) pintar();
    }
  }

  function bajar() {
    if (!listo) return;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(listo.archivo), download: listo.nombre });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }

  async function compartir() {
    if (!listo || !puedeCompartir(listo)) return;
    try {
      await navigator.share({ files: [archivoCompartir(listo)], title: ficha?.nombre ?? '' });
    } catch (e) {
      // cerrar el menú sin elegir no es un error
      if (e.name !== 'AbortError') { error = { titulo: t('No se pudo compartir: {error}', { error: e.message }), detalle: '' }; pintar(); }
    }
  }

  // ── eventos ───────────────────────────────────────────────────────────────
  const vista = document.querySelector('.vista[data-vista="exportar"]');
  const cambiar = (k, v) => {
    opciones = { ...opciones, [k]: v };
    error = null;
    pintar();
  };
  vista.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-opcion]');
    if (!b || b.disabled) return;
    const v = b.dataset.valor;
    cambiar(b.dataset.opcion, b.dataset.opcion === 'bits' ? Number(v) : v);
  });
  $('exportar-calidad').addEventListener('input', (ev) => cambiar('calidad', Number(ev.target.value)));
  $('exportar-comprimir').addEventListener('change', (ev) => cambiar('comprimir', ev.target.checked));
  $('exportar-preparar').addEventListener('click', preparar);
  $('exportar-bajar').addEventListener('click', bajar);
  $('exportar-compartir').addEventListener('click', compartir);

  // ── abrir ─────────────────────────────────────────────────────────────────
  async function medidas(ruta) {
    try {
      const cab = await cabeceraFits(await almacen.archivo(ruta));
      return Number(cab?.NAXIS1) > 0 ? [Number(cab.NAXIS1), Number(cab.NAXIS2)] : null;
    } catch { return null; }
  }

  async function abrir() {
    const gen = ++generacion;
    const nuevo = parametroVista();
    $('exportar-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('exportar-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    $('exportar-ir-editar').href = `#/editar/${encodeURIComponent(nuevo)}`;
    $('exportar-cuerpo').dataset.listo = 'no';
    if (nuevo !== id) {
      listo = null;
      error = null;
      opciones = exportacionPorDefecto();
    }
    id = nuevo;
    try {
      ficha = await repo.obtener(id);
    } catch (e) {
      if (gen !== generacion) return;
      ficha = null;
      $('exportar-nombre').textContent = t('Proyecto no encontrado');
      $('exportar-vacio-texto').textContent = e.codigo === 'no-existe' ? t('Ese proyecto ya no existe.') : t('No se pudo abrir: {error}', { error: e.message });
      $('exportar-vacio').hidden = false;
      $('exportar-ir-procesar').hidden = true;
      $('exportar-cuerpo').hidden = true;
      $('exportar-cuerpo').dataset.listo = 'si';
      return;
    }
    $('exportar-nombre').textContent = ficha.nombre;
    document.title = `${APP} · ${t('exportar')} ${ficha.nombre}`;
    const c = `proyectos/${id}`;
    const [lineal, editado] = await Promise.all([medidas(`${c}/resultado.fit`), almacen.existe(`${c}/editado.fit`)]);
    let ed = null;
    try { ed = JSON.parse(await almacen.leerTexto(`${c}/edicion.json`)).aplicado ?? null; } catch { /* sin editar */ }
    const dimEditado = editado ? await medidas(`${c}/editado.fit`) : null;
    if (gen !== generacion) return;
    if (!lineal) {
      $('exportar-vacio-texto').textContent = t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás exportarlo.');
      $('exportar-vacio').hidden = false;
      $('exportar-ir-procesar').hidden = false;
      $('exportar-cuerpo').hidden = true;
      $('exportar-cuerpo').dataset.listo = 'si';
      return;
    }
    hayEditado = editado;
    dims = { lineal, editado: dimEditado };
    try { resumen = ed ? resumirEdicion(ed) : null; } catch { resumen = null; }
    // si el tamaño elegido ya no reduce nada, vuelve al original
    const d = dimOrigen();
    if (TAMANOS[opciones.tamano] && d && Math.max(...d) <= TAMANOS[opciones.tamano]) opciones = { ...opciones, tamano: 'original' };
    $('exportar-vacio').hidden = true;
    $('exportar-cuerpo').hidden = false;
    pintar();
    $('exportar-cuerpo').dataset.listo = 'si';
  }

  alCambiar(() => { if (visible()) pintar(); });
  alAbrir('exportar', abrir);
  if (vistaActual() === 'exportar') abrir();
}

