// vista-catalogos.js — tarjeta «Catálogos de estrellas» de Ajustes (G1b).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Descargar, comprobar y borrar los catálogos de catalogos.js. Antes de descargar:
//   - con datos móviles (navigator.connection, en Chrome Android) o «ahorro de datos», avisa y
//     pide pulsar otra vez;
//   - mira si cabe (navigator.storage.estimate) y pide al navegador que no borre el almacén
//     por su cuenta (navigator.storage.persist).
// Los catálogos se piden al propio sitio (../catalogos/ desde app/). iniciarCatalogos()
// devuelve la función que app.js llama al abrir Ajustes.

import { t, locale } from './idioma.js';
import { tamañoLegible } from './vista-proyectos.js';
import { anotarFallo } from './informe.js';
import {
  leerIndice, descargarCatalogos, verificarCatalogos, estadoCatalogos, borrarCatalogos,
} from './catalogos.js';

/** ¿Conexión de datos móviles o con ahorro de datos? (solo lo dicen algunos navegadores) */
export function conDatosMoviles(conexion = globalThis.navigator?.connection) {
  return !!conexion && (conexion.type === 'cellular' || conexion.saveData === true);
}

/** Qué decir de un fallo de descarga o comprobación. */
export function explicarFalloCatalogos(e) {
  if (e?.name === 'QuotaExceededError' || /quota|space|espacio/i.test(e?.message ?? ''))
    return t('No queda espacio en el navegador para los catálogos. Borra proyectos que ya no necesites y vuelve a intentarlo.');
  if (e?.codigo === 'verificacion')
    return t('{archivo} llegó dañado. Vuelve a descargarlos.', { archivo: e.archivo ?? t('Un catálogo') });
  if (e?.codigo === 'falta')
    return t('Falta {archivo}. Vuelve a descargarlos.', { archivo: e.archivo });
  if (e?.codigo === 'red')
    return t('No se pudieron descargar: revisa la conexión y vuelve a intentarlo.');
  return t('No se pudieron descargar los catálogos: {error}', { error: e?.message ?? String(e) });
}

export function iniciarCatalogos(almacen, { base = new URL('../catalogos/', location.href).href } = {}) {
  const $ = (x) => document.getElementById(x);
  let indice = null;          // el del sitio (null: aún no o no hay)
  let sinIndice = null;       // por qué no hay índice: 'no-hay' | 'sin-conexion'
  let estado = null;          // estadoCatalogos()
  let trabajo = null;         // {tipo: 'descargar'|'comprobar', control}
  let confirmado = false;     // con datos móviles, la segunda pulsación descarga
  let resultado = '';         // texto tras comprobar

  const tamañoDescarga = () => indice && tamañoLegible(indice.archivos.reduce((s, a) => s + (a.bytesComprimido ?? a.bytes), 0));
  const tamañoInstalado = () => indice && tamañoLegible(indice.archivos.reduce((s, a) => s + a.bytes, 0));

  function textoEstado() {
    if (trabajo?.tipo === 'descargar') return t('Descargando…');
    if (trabajo?.tipo === 'comprobar') return t('Comprobando…');
    if (estado?.instalados) {
      const fecha = new Date(estado.fecha).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
      return t('Descargados el {fecha}: {tamaño}. Siril los usa para reconocer las estrellas sin conexión.',
        { fecha, tamaño: tamañoLegible(estado.bytes) });
    }
    if (!estado) return t('Mirando…');
    if (estado.motivo === 'incompletos') return t('Incompletos: hay que descargarlos otra vez.');
    if (sinIndice === 'no-hay') return t('Esta página no trae catálogos para descargar (solo el sitio publicado).');
    if (sinIndice === 'sin-conexion') return t('Sin descargar. Hace falta conexión para descargarlos.');
    if (!indice) return t('Mirando…');
    return t('Sin descargar. Ocupan {tamaño} en el navegador; la descarga es de {descarga}.',
      { tamaño: tamañoInstalado(), descarga: tamañoDescarga() });
  }

  function pintar() {
    $('catalogos-estado').textContent = resultado || textoEstado();
    const ocupado = !!trabajo;
    const instalados = !!estado?.instalados;
    const puedeDescargar = !ocupado && !instalados && !!indice;
    $('catalogos-descargar').hidden = !puedeDescargar;
    $('catalogos-descargar').textContent = confirmado ? t('Descargar igualmente')
      : t('Descargar ({tamaño})', { tamaño: tamañoDescarga() ?? '' });
    $('catalogos-cancelar').hidden = trabajo?.tipo !== 'descargar';
    $('catalogos-comprobar').hidden = ocupado || !instalados;
    $('catalogos-borrar').hidden = ocupado || !(instalados || estado?.motivo === 'incompletos');
    $('catalogos-progreso').hidden = !ocupado;
    $('catalogos-aviso').hidden = !confirmado || ocupado;
  }

  function progreso({ archivo, hecho, total }, verbo) {
    $('catalogos-barra').style.width = `${total ? Math.min(100, (100 * hecho) / total) : 0}%`;
    $('catalogos-texto').textContent = t('{verbo} {archivo}: {hecho} de {total}',
      { verbo, archivo, hecho: tamañoLegible(hecho), total: tamañoLegible(total) });
  }

  function error(texto) {
    $('catalogos-error').textContent = texto;
    $('catalogos-error').hidden = !texto;
  }

  // data-mirando: mientras se mira el estado (las capturas esperan a que acabe)
  async function mirar() {
    $('ajustes-catalogos').dataset.mirando = 'si';
    estado = await estadoCatalogos(almacen).catch(() => ({ instalados: false, motivo: 'no' }));
    if (!indice) {
      try {
        indice = await leerIndice(base);
        sinIndice = null;
      } catch (e) {
        sinIndice = /HTTP 404/.test(e.message) || e.codigo === 'indice' ? 'no-hay' : 'sin-conexion';
      }
    }
    pintar();
    delete $('ajustes-catalogos').dataset.mirando;
  }

  async function descargar() {
    error('');
    resultado = '';
    if (conDatosMoviles() && !confirmado) {
      confirmado = true;
      $('catalogos-aviso').textContent = t('Parece que estás con datos móviles: la descarga es de {descarga}. Mejor con Wi‑Fi.',
        { descarga: tamañoDescarga() });
      pintar();
      return;
    }
    confirmado = false;
    const necesita = indice.archivos.reduce((s, a) => s + a.bytes, 0);
    const e = await navigator.storage?.estimate?.().catch(() => null);
    if (e?.quota && e.quota - e.usage < necesita * 1.2) {
      error(t('No hay sitio: hacen falta {necesita} y en el navegador quedan {libre}.',
        { necesita: tamañoLegible(necesita * 1.2), libre: tamañoLegible(e.quota - e.usage) }));
      return;
    }
    await navigator.storage?.persist?.().catch(() => false);
    const control = new AbortController();
    trabajo = { tipo: 'descargar', control };
    progreso({ archivo: indice.archivos[0].archivo, hecho: 0, total: 1 }, t('Descargando'));
    pintar();
    try {
      await descargarCatalogos({ almacen, base, senal: control.signal,
        alProgreso: (p) => progreso(p, t('Descargando')) });
    } catch (x) {
      if (x?.name !== 'AbortError') {
        error(explicarFalloCatalogos(x));
        anotarFallo('catálogos', t('No se pudieron descargar los catálogos'), x?.message ?? String(x));
      }
    } finally {
      trabajo = null;
      await mirar();
    }
  }

  async function comprobar() {
    error('');
    resultado = '';
    trabajo = { tipo: 'comprobar' };
    progreso({ archivo: estado.archivos[0], hecho: 0, total: 1 }, t('Comprobando'));
    pintar();
    try {
      await verificarCatalogos(almacen, estado.marca, (p) => progreso(p, t('Comprobando')));
      resultado = t('Comprobados: están bien.');
    } catch (x) {
      error(explicarFalloCatalogos(x));
      anotarFallo('catálogos', t('Los catálogos no están bien'), x?.message ?? String(x));
      // dañados: se borran, para poder descargarlos otra vez
      await borrarCatalogos(almacen).catch(() => {});
    } finally {
      trabajo = null;
      const r = resultado;
      await mirar();
      resultado = r;
      pintar();
    }
  }

  $('catalogos-descargar').addEventListener('click', descargar);
  $('catalogos-cancelar').addEventListener('click', () => trabajo?.control?.abort());
  $('catalogos-comprobar').addEventListener('click', comprobar);
  $('catalogos-borrar').addEventListener('click', async () => {
    error('');
    resultado = '';
    await borrarCatalogos(almacen);
    await mirar();
  });

  return () => {
    if (trabajo) return;
    resultado = '';
    mirar();
  };
}
