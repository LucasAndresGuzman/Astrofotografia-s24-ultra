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
// Con la astrometría resuelta (astrometria.json, G2b) dibuja encima, en un canvas del tamaño del
// marco, las constelaciones, los objetos y las estrellas con nombre (anotaciones.js, G2c): las
// líneas y las letras no cambian de grosor con el zoom y las etiquetas que se tapan no salen.
import { APP } from './nombre.js';
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { cabeceraFits } from './clasificar.js';
import { Encuadre, esDobleToque } from './encuadre.js';
import { resumirEdicion } from './edicion.js';
import { t, idioma } from './idioma.js';
import { calcularAnotaciones, colocarEtiquetas } from './anotaciones.js';

const PASO_ZOOM = 1.5;           // botones + y − y teclado
const PASO_FLECHA = 60;          // px por pulsación de flecha
const TOQUE_PX = 10;             // un toque que se mueve más es un arrastre
const PIXELADO = 200;            // desde este %, los píxeles se ven como cuadrados
const CAPAS = ['constelaciones', 'objetos', 'estrellas'];
const CLAVE_CAPAS = 'siril-visor-capas';   // localStorage: las capas encendidas
const COLOR = {
  linea: 'rgba(110, 160, 255, 0.6)', constelacion: 'rgba(150, 190, 255, 0.9)',
  objeto: 'rgba(255, 185, 80, 0.95)', estrella: 'rgba(255, 240, 190, 0.95)', fondo: 'rgba(0, 0, 0, 0.75)',
};

export function iniciarVisor(almacen) {
  const $ = (id) => document.getElementById(id);
  const repo = new Proyectos(almacen);
  const marco = $('visor-marco');
  const img = $('visor-img');
  let encuadre = null;
  let url = null;
  let id = null;
  let generacion = 0;   // descarta una carga vieja si se abre otro proyecto mientras tanto
  const lienzo = $('visor-anotaciones');
  let anotaciones = null;   // {lineas, objetos} en píxeles de vista.jpg
  let capas = new Set(CAPAS);
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_CAPAS));
    if (Array.isArray(g)) capas = new Set(g.filter((c) => CAPAS.includes(c)));
  } catch { /* todas */ }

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
    dibujar();
  }

  // ── anotaciones (G2c) ──────────────────────────────────────────────────────
  // se dibujan con cada cambio del encuadre (los pointermove ya llegan uno por fotograma);
  // unos pocos cientos de trazos, menos de un milisegundo
  function dibujar() {
    const r = marco.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const [w, h] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
    if (lienzo.width !== w || lienzo.height !== h) Object.assign(lienzo, { width: w, height: h });
    const ctx = lienzo.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const e = encuadre;
    if (!e || !anotaciones || !capas.size) { lienzo.hidden = true; marco.dataset.etiquetas = '0'; return; }
    lienzo.hidden = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (x) => e.x + x * e.escala, Y = (y) => e.y + y * e.escala;
    // solo sobre la foto, no en las franjas de los lados
    const borde = [X(0), Y(0), X(e.ancho), Y(e.alto)];
    ctx.save();
    ctx.beginPath();
    ctx.rect(borde[0], borde[1], borde[2] - borde[0], borde[3] - borde[1]);
    ctx.clip();
    const fuera = (x, y, m) => x < -m || y < -m || x > r.width + m || y > r.height + m;
    ctx.lineJoin = 'round';
    if (capas.has('constelaciones')) {
      ctx.strokeStyle = COLOR.linea;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const l of anotaciones.lineas) {
        ctx.moveTo(X(l[0]), Y(l[1]));
        for (let i = 2; i < l.length; i += 2) ctx.lineTo(X(l[i]), Y(l[i + 1]));
      }
      ctx.stroke();
    }
    // etiquetas: cada una con su marca; las que se tapan con otra más importante no salen
    const etiquetas = [];
    for (const o of anotaciones.objetos) {
      const capa = o.tipo === 'constelacion' ? 'constelaciones' : o.tipo === 'estrella' ? 'estrellas' : 'objetos';
      if (!capas.has(capa)) continue;
      const [x, y] = [X(o.x), Y(o.y)];
      if (fuera(x, y, 40)) continue;
      const marca = o.tipo === 'constelacion' ? 0 : o.tipo === 'estrella' ? 6 : Math.max(7, o.radio * e.escala);
      const grande = o.tipo === 'constelacion';
      ctx.font = grande ? '600 14px system-ui, sans-serif' : '12px system-ui, sans-serif';
      const ancho = ctx.measureText(o.titulo).width;
      const alto = grande ? 16 : 14;
      // la constelación, centrada en su punto; lo demás, a la derecha de la marca (a la
      // izquierda si no cabe en la foto)
      const lado = Math.min(marca, 40) + 4;
      const tx = grande ? x - ancho / 2
        : x + lado + ancho > Math.min(borde[2], r.width) ? x - lado - ancho : x + lado;
      const ty = grande ? y : y + (marca > 40 ? -marca * 0.7 : 0);
      etiquetas.push({ ...o, sx: x, sy: y, marca, tx, ty, grande, caja: [tx - 2, ty - alto / 2 - 1, tx + ancho + 2, ty + alto / 2 + 1] });
    }
    const puestas = colocarEtiquetas(etiquetas);
    ctx.textBaseline = 'middle';
    for (const o of puestas) {
      if (o.marca) {
        ctx.strokeStyle = COLOR.fondo;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(o.sx, o.sy, o.marca, 0, 2 * Math.PI); ctx.stroke();
        ctx.strokeStyle = o.tipo === 'estrella' ? COLOR.estrella : COLOR.objeto;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(o.sx, o.sy, o.marca, 0, 2 * Math.PI); ctx.stroke();
      }
      ctx.font = o.grande ? '600 14px system-ui, sans-serif' : '12px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLOR.fondo;
      ctx.strokeText(o.titulo, o.tx, o.ty);
      ctx.fillStyle = o.grande ? COLOR.constelacion : o.tipo === 'estrella' ? COLOR.estrella : COLOR.objeto;
      ctx.fillText(o.titulo, o.tx, o.ty);
    }
    ctx.restore();
    marco.dataset.etiquetas = String(puestas.length);
  }

  function pintarCapas() {
    for (const c of CAPAS) $(`visor-capa-${c}`).setAttribute('aria-pressed', String(capas.has(c)));
    dibujar();
  }
  for (const c of CAPAS) {
    $(`visor-capa-${c}`).addEventListener('click', () => {
      if (capas.has(c)) capas.delete(c); else capas.add(c);
      try { localStorage.setItem(CLAVE_CAPAS, JSON.stringify([...capas])); } catch { /* sin guardar */ }
      pintarCapas();
    });
  }
  pintarCapas();

  /** astrometria.json, si vale para este resultado; si no, null y el porqué. */
  async function leerAstrometria(proyecto, resultado, original, vista) {
    let a;
    try { a = JSON.parse(await almacen.leerTexto(`proyectos/${proyecto}/astrometria.json`)); } catch { return null; }
    if (!a?.wcs || !Array.isArray(a.tamano)) return null;
    if (a.resultadoModificado != null && resultado && a.resultadoModificado !== resultado.lastModified) return { motivo: 'desactualizada' };
    if (a.tamano[0] !== original[0] || a.tamano[1] !== original[1]) return { motivo: 'desactualizada' };
    try {
      return calcularAnotaciones(a.wcs, { tamano: a.tamano, vista, idioma: idioma() });
    } catch (e) {
      console.warn('anotaciones:', e);
      return null;
    }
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
    $('visor-capas').hidden = true;
    anotaciones = null;
    pintar();
  }

  async function abrir() {
    const n = ++generacion;
    const nuevo = parametroVista();
    id = nuevo;
    $('visor-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('visor-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    marco.dataset.listo = 'no';
    anotaciones = null;   // las del proyecto anterior, fuera ya
    dibujar();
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
    document.title = `${APP} · ${ficha.nombre}`;
    const c = `proyectos/${nuevo}`;
    const jpg = await almacen.archivo(`${c}/vista.jpg`).catch(() => null);
    if (n !== generacion) return;
    if (!jpg) {
      vacio(t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás verlo de cerca.'), true);
      marco.dataset.listo = 'si';
      return;
    }
    const resultado = await almacen.archivo(`${c}/resultado.fit`).catch(() => null);
    const cab = resultado ? await cabeceraFits(resultado).catch(() => null) : null;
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
    const a = await leerAstrometria(nuevo, resultado, original, [ancho, alto]);
    if (n !== generacion) return;
    anotaciones = a?.lineas ? a : null;
    $('visor-capas').hidden = !anotaciones;
    $('visor-capas-aviso').hidden = a?.motivo !== 'desactualizada';
    if (a?.motivo === 'desactualizada') $('visor-capas').hidden = false;
    for (const c of CAPAS) $(`visor-capa-${c}`).disabled = !anotaciones;
    marco.dataset.anotaciones = anotaciones ? `${anotaciones.lineas.length} ${anotaciones.objetos.length}` : '';
    encuadre = new Encuadre({ ancho, alto, factor: ancho / original[0], dpr: devicePixelRatio || 1 });
    medir();
    marco.dataset.listo = 'si';
  }

  alAbrir('visor', abrir);
  if (vistaActual() === 'visor') abrir();
}
