// vista-visor.js — visor del resultado de un proyecto (E9): zoom y desplazamiento con gestos.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/visor/<id>. Muestra vista.jpg del proyecto (el resultado estirado por Siril al procesar, E8)
// con la cuenta de encuadre.js:
//   - pellizcar con dos dedos acerca y aleja; el punto entre los dedos los sigue;
//   - arrastrar con un dedo o el ratón mueve la imagen;
//   - tocar dos veces (o doble clic) pasa de ajustada a 1:1 en ese punto, y vuelta;
//   - la rueda del ratón (o el pellizco del panel táctil) acerca y aleja bajo el puntero;
//   - teclado en el marco: + y − acercan y alejan, 0 ajusta, 1 pone 1:1, flechas mueven.
// El porcentaje es respecto al resultado original (tamaño de la cabecera de resultado.fit).
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { cabeceraFits } from './clasificar.js';
import { Encuadre, esDobleToque } from './encuadre.js';
import { resumirEdicion } from './edicion.js';
import { t } from './idioma.js';

const PASO_ZOOM = 1.5;           // botones + y − y teclado
const PASO_FLECHA = 60;          // px por pulsación de flecha
const TOQUE_PX = 10;             // un toque que se mueve más es un arrastre
const PIXELADO = 200;            // desde este %, los píxeles se ven como cuadrados

export function iniciarVisor(almacen) {
  const $ = (id) => document.getElementById(id);
  const repo = new Proyectos(almacen);
  const marco = $('visor-marco');
  const img = $('visor-img');
  let encuadre = null;
  let url = null;
  let id = null;
  let generacion = 0;   // descarta una carga vieja si se abre otro proyecto mientras tanto

  function pintar() {
    const e = encuadre;
    const listo = Boolean(e);
    for (const b of ['visor-menos', 'visor-mas', 'visor-ajustar', 'visor-1a1']) $(b).disabled = !listo;
    if (!listo) { $('visor-zoom').textContent = '—'; return; }
    img.style.transform = `translate(${e.x}px, ${e.y}px) scale(${e.escala})`;
    const pct = e.porcentaje;
    $('visor-zoom').textContent = `${pct >= 10 ? Math.round(pct) : pct.toFixed(1).replace('.', ',')} %`;
    marco.classList.toggle('pixelado', pct >= PIXELADO - 0.5);
    $('visor-menos').disabled = e.ajustada;
    $('visor-ajustar').disabled = e.ajustada;
    $('visor-mas').disabled = e.escala >= e.maximo * 0.999;
    $('visor-1a1').disabled = Math.abs(e.escala - Math.min(e.maximo, Math.max(e.minimo, e.unoAUno))) < 1e-9;
    // para las pruebas
    Object.assign(marco.dataset, { escala: e.escala.toFixed(5), x: e.x.toFixed(2), y: e.y.toFixed(2), ajustada: e.ajustada ? 'si' : 'no' });
  }

  function medir() {
    if (!encuadre) return;
    const r = marco.getBoundingClientRect();
    if (r.width && r.height) { encuadre.marco(r.width, r.height); pintar(); }
  }
  new ResizeObserver(medir).observe(marco);

  // ── gestos ─────────────────────────────────────────────────────────────
  const dedos = new Map();   // pointerId → {x, y} en coordenadas del marco
  let pellizco = null;       // {d0, s0, ix, iy}
  let toque = null;          // el dedo que puede ser un toque: {id, x0, y0, t0, movido}
  let ultimoToque = null;    // {x, y, t} del último toque, para el doble toque

  const local = (ev) => {
    const r = marco.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const medio = () => {
    const [a, b] = [...dedos.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  function empezarPellizco() {
    const m = medio();
    const [ix, iy] = encuadre.aImagen(m.x, m.y);
    pellizco = { d0: Math.max(m.d, 1), s0: encuadre.escala, ix, iy };
  }

  marco.addEventListener('pointerdown', (ev) => {
    if (!encuadre || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    marco.setPointerCapture(ev.pointerId);
    dedos.set(ev.pointerId, local(ev));
    if (dedos.size === 1) {
      const p = local(ev);
      toque = { id: ev.pointerId, x0: p.x, y0: p.y, t0: ev.timeStamp, movido: false };
    } else {
      toque = null;
      if (dedos.size === 2) empezarPellizco();
    }
    ev.preventDefault();
  });

  marco.addEventListener('pointermove', (ev) => {
    if (!encuadre || !dedos.has(ev.pointerId)) return;
    const antes = dedos.get(ev.pointerId);
    const ahora = local(ev);
    dedos.set(ev.pointerId, ahora);
    if (toque?.id === ev.pointerId && Math.hypot(ahora.x - toque.x0, ahora.y - toque.y0) > TOQUE_PX) toque.movido = true;
    if (dedos.size === 1) {
      encuadre.mover(ahora.x - antes.x, ahora.y - antes.y);
    } else if (dedos.size === 2 && pellizco) {
      const m = medio();
      encuadre.colocar(pellizco.s0 * m.d / pellizco.d0, pellizco.ix, pellizco.iy, m.x, m.y);
    }
    pintar();
  });

  function soltar(ev) {
    if (!dedos.has(ev.pointerId)) return;
    dedos.delete(ev.pointerId);
    pellizco = null;
    if (dedos.size === 2) empezarPellizco();   // un tercer dedo que se va
    if (ev.type === 'pointerup' && toque?.id === ev.pointerId && !toque.movido) {
      const p = { ...local(ev), t: ev.timeStamp };
      if (esDobleToque(ultimoToque, p)) {
        encuadre.alternar(p.x, p.y);
        ultimoToque = null;
        pintar();
      } else {
        ultimoToque = p;
      }
    }
    toque = null;
  }
  marco.addEventListener('pointerup', soltar);
  marco.addEventListener('pointercancel', soltar);
  marco.addEventListener('lostpointercapture', soltar);

  marco.addEventListener('wheel', (ev) => {
    if (!encuadre) return;
    ev.preventDefault();
    const unidad = ev.deltaMode === 1 ? 40 : ev.deltaMode === 2 ? 800 : 1;   // líneas, páginas
    const p = local(ev);
    // ctrlKey: pellizco del panel táctil (Chrome lo manda como rueda), más sensible
    encuadre.zoomEn(encuadre.escala * Math.exp(-ev.deltaY * unidad * (ev.ctrlKey ? 0.01 : 0.002)), p.x, p.y);
    pintar();
  }, { passive: false });

  const zoomCentro = (f) => { encuadre.zoomEn(encuadre.escala * f); pintar(); };
  const unoAUno = () => { encuadre.zoomEn(encuadre.unoAUno); pintar(); };
  const ajustar = () => { encuadre.ajustar(); pintar(); };
  marco.addEventListener('keydown', (ev) => {
    if (!encuadre || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const flechas = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (ev.key === '+' || ev.key === '=') zoomCentro(PASO_ZOOM);
    else if (ev.key === '-') zoomCentro(1 / PASO_ZOOM);
    else if (ev.key === '0') ajustar();
    else if (ev.key === '1') unoAUno();
    else if (flechas[ev.key]) { encuadre.mover(...flechas[ev.key].map((v) => v * PASO_FLECHA)); pintar(); }
    else return;
    ev.preventDefault();
  });
  $('visor-mas').addEventListener('click', () => zoomCentro(PASO_ZOOM));
  $('visor-menos').addEventListener('click', () => zoomCentro(1 / PASO_ZOOM));
  $('visor-ajustar').addEventListener('click', ajustar);
  $('visor-1a1').addEventListener('click', unoAUno);

  // ── abrir un proyecto ─────────────────────────────────────────────────────
  function vacio(texto, conEnlace) {
    encuadre = null;
    img.hidden = true;
    marco.hidden = true;
    $('visor-vacio').hidden = false;
    $('visor-controles').hidden = true;
    $('visor-vacio-texto').textContent = texto;
    $('visor-ir-procesar').hidden = !conEnlace;
    Object.assign($('visor-datos'), { textContent: '', title: '' });
    $('visor-editar').hidden = true;
    $('visor-exportar').hidden = true;
    $('visor-astrometria').hidden = true;
    pintar();
  }

  async function abrir() {
    const n = ++generacion;
    const nuevo = parametroVista();
    id = nuevo;
    $('visor-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('visor-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    marco.dataset.listo = 'no';
    let ficha;
    try {
      ficha = await repo.obtener(nuevo);
    } catch (e) {
      if (n !== generacion) return;
      $('visor-nombre').textContent = t('Proyecto no encontrado');
      vacio(e.codigo === 'no-existe' ? t('Ese proyecto ya no existe.') : t('No se pudo abrir: {error}', { error: e.message }), false);
      marco.dataset.listo = 'si';
      return;
    }
    $('visor-nombre').textContent = ficha.nombre;
    document.title = `Siril · ${ficha.nombre}`;
    const c = `proyectos/${nuevo}`;
    const jpg = await almacen.archivo(`${c}/vista.jpg`).catch(() => null);
    if (n !== generacion) return;
    if (!jpg) {
      vacio(t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás verlo de cerca.'), true);
      marco.dataset.listo = 'si';
      return;
    }
    const cab = await almacen.archivo(`${c}/resultado.fit`).then((f) => cabeceraFits(f)).catch(() => null);
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(jpg);
    img.src = url;
    try {
      await img.decode();
    } catch {
      if (n !== generacion) return;
      vacio(t('La vista previa del resultado está dañada: vuelve a procesar el proyecto.'), true);
      marco.dataset.listo = 'si';
      return;
    }
    if (n !== generacion) return;
    const [ancho, alto] = [img.naturalWidth, img.naturalHeight];
    const original = Number(cab?.NAXIS1) > 0 ? [Number(cab.NAXIS1), Number(cab.NAXIS2)] : [ancho, alto];
    img.style.width = `${ancho}px`;
    img.style.height = `${alto}px`;
    img.hidden = false;
    marco.hidden = false;
    $('visor-vacio').hidden = true;
    $('visor-controles').hidden = false;
    // con una edición aplicada (E10, E11), vista.jpg es la editada
    let edicion = null;
    try { edicion = JSON.parse(await almacen.leerTexto(`proyectos/${nuevo}/edicion.json`)).aplicado ?? null; } catch { /* sin editar */ }
    if (n !== generacion) return;
    // solo los pasos («GHT + fondo + curvas»), para que quepa en una línea; los valores, al
    // pasar el dedo o el ratón
    let resumen = null;
    try { resumen = edicion ? resumirEdicion(edicion) : null; } catch { resumen = { corto: t('sin detalles'), largo: '' }; }
    const datos = $('visor-datos');
    datos.textContent = `${original[0]}×${original[1]} px` +
      (original[0] !== ancho ? ` · ${t('vista previa de {ancho}×{alto}', { ancho, alto })}` : '') +
      ` · ${resumen ? t('editado ({pasos})', { pasos: resumen.corto }) : t('estirado para verlo')}`;
    datos.title = resumen?.largo ?? '';
    Object.assign($('visor-editar'), { href: `#/editar/${encodeURIComponent(nuevo)}`, hidden: false });
    Object.assign($('visor-exportar'), { href: `#/exportar/${encodeURIComponent(nuevo)}`, hidden: false });
    Object.assign($('visor-astrometria'), { href: `#/astrometria/${encodeURIComponent(nuevo)}`, hidden: false });
    encuadre = new Encuadre({ ancho, alto, factor: ancho / original[0], dpr: devicePixelRatio || 1 });
    medir();
    marco.dataset.listo = 'si';
  }

  alAbrir('visor', abrir);
  if (vistaActual() === 'visor') abrir();
}
