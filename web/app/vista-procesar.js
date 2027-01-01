// vista-procesar.js — pantalla de procesado de un proyecto (E8): el script de Siril del
// generador (E6) ejecutado paso a paso con el motor, con progreso, registro desplegable,
// cancelar, y el resultado (o el error) al final.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/procesar/<id>. Antes de empezar se ve el plan (los pasos que hará Siril según las tomas) y
// la cámara, que se deduce de las luces (formato RAW, JPEG/TIFF o cabecera FITS) y se puede
// cambiar. El procesado sigue aunque se cambie de vista: al volver se ve cómo va. El motor es
// uno solo (motor-compartido.js): mientras procesa, la página de apilar espera, y al revés.
//
// En el proyecto quedan resultado.fit (lineal, 32 o 16 bits), vista.jpg (estirada) y masters/;
// los intermedios (process/) se borran al terminar bien, salvo que los ajustes digan otra cosa.
// Las opciones de apilado (E18a, apilado.js) son de cada proyecto: procesado.json.
// Los ajustes (E13: hilos, memoria, resolución, bits) entran en el paso «Preparar» del script.
import { APP } from './nombre.js';
import { Proyectos, TIPOS } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { generarScript } from './script-siril.js';
import { fotosFuera } from './fuera.js';
import { APILADO_DEFECTO, VALORES, NOMBRES_RECHAZO, enFrase, limpiarApilado, opcionesApilado, resumirApilado } from './apilado.js';
import { leerAjustes, opcionesScript, resumirAjustes, pintarResumen, espacioLibre } from './ajustes.js';
import { cabeceraFits } from './clasificar.js';
import { AlmacenMemoria } from './almacen.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { tamañoLegible } from './vista-proyectos.js';
import { ayudaFallo, pintarFallo } from './errores.js';
import { t as tr, tn } from './idioma.js';

const RAW = /\.(dng|cr[23]|nef|arw|orf|rw2|raf|pef)$/i;
const RGB = /\.(jpe?g|png|tiff?)$/i;
const MAX_VISTA = 4096;     // lado mayor de la vista previa (el visor, E9, la usa para el 1:1)
const MAX_LINEAS = 3000;    // del registro
const PLURAL = { lights: tr('luz'), darks: tr('oscuras'), flats: tr('planas'), biases: tr('bias') };

/** {camara, motivo} según la primera toma de luz del proyecto (repo: Proyectos). */
export async function deducirCamara(repo, id, luces) {
  const n = luces[0]?.nombre ?? '';
  if (RAW.test(n)) return { camara: 'color', motivo: tr('por el formato ({ext})', { ext: n.split('.').pop().toUpperCase() }) };
  if (RGB.test(n)) return { camara: 'rgb', jpeg: /\.jpe?g$/i.test(n), motivo: tr('por el formato ({ext})', { ext: n.split('.').pop().toUpperCase() }) };
  // sin luces, o con una que no se puede leer, no hay pistas (el await va dentro del catch:
  // archivoToma también falla si la toma no existe)
  const cab = n ? await repo.archivoToma(id, 'lights', n).then((f) => cabeceraFits(f)).catch(() => null) : null;
  if (cab?.BAYERPAT) return { camara: 'color', motivo: tr('cabecera FITS: BAYERPAT = {v}', { v: cab.BAYERPAT }) };
  if (Number(cab?.NAXIS3) === 3) return { camara: 'rgb', motivo: tr('cabecera FITS: 3 canales') };
  return { camara: 'mono', motivo: tr(cab ? 'cabecera FITS sin BAYERPAT' : 'sin pistas: monocromo') };
}

/** Nombre de archivo para descargar: sin acentos (Chromium cambia por «download» los nombres
 *  con caracteres fuera de ASCII en descargas de blob) ni caracteres prohibidos. */
export function nombreDescarga(nombre, ext) {
  const base = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]|[\\/:*?"<>|]/g, '_').trim();
  return `${base || 'resultado'}.${ext}`;
}

/** «1 min 05 s», «12 s», «850 ms». */
export function duracion(ms) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

class FalloPaso extends Error {
  constructor(linea, r, cancelado) {
    super(cancelado ? 'cancelado' : tr('Siril no pudo ejecutar «{comando}»', { comando: linea }));
    this.cancelado = cancelado;
    this.registro = r?.registro ?? [];
  }
}

export function iniciarProcesar(almacen) {
  const repo = new Proyectos(almacen);
  const $ = (x) => document.getElementById(x);
  const enDisco = !(almacen instanceof AlmacenMemoria);

  let id = null;            // proyecto en pantalla
  let ficha = null;         // su ficha con recuento
  let camara = null;        // elegida
  let deducida = null;      // {camara, motivo, de: la foto de la que se dedujo}
  let apilado = { ...APILADO_DEFECTO };  // opciones de apilado del proyecto (E18a)
  let plan = null;          // generarScript(...) o {error}
  let ajustes = leerAjustes();  // los del plan (E13)
  let trabajo = null;       // el último procesado (en curso o terminado), de cualquier proyecto
  let reloj = null;
  let apertura = 0;         // la última llamada a abrir(): las anteriores se abandonan

  // ── pintar ────────────────────────────────────────────────────────────────
  const visible = (t) => vistaActual() === 'procesar' && t && t.id === id;

  function pasosDe(t) {
    if (t) return t.pasos;
    if (!plan?.pasos) return [];
    return [...plan.pasos, { id: 'vista', titulo: tr('Vista previa') }].map((p) => ({ ...p, estado: 'pendiente' }));
  }

  function pintarPasos() {
    const t = trabajo?.id === id ? trabajo : null;
    $('procesar-pasos').replaceChildren(...pasosDe(t).map((p) => {
      const li = document.createElement('li');
      li.dataset.paso = p.id;
      li.dataset.estado = p.estado;
      const marca = Object.assign(document.createElement('span'), { className: 'marca' });
      const titulo = Object.assign(document.createElement('span'), { className: 'titulo-paso', textContent: p.titulo });
      const tiempo = Object.assign(document.createElement('span'), { className: 'tiempo',
        textContent: p.estado === 'hecha' ? duracion(p.ms) : p.estado === 'activa' && t?.fraccion >= 0 ? `${Math.round(t.fraccion * 100)} %` : '' });
      li.append(marca, titulo, tiempo);
      return li;
    }));
  }

  function pintarProgreso(t) {
    const caja = $('procesar-progreso');
    caja.hidden = !t || t.estado !== 'en-curso';
    if (caja.hidden) return;
    const n = t.pasos.length;
    const p = t.pasos[t.actual];
    const dentro = p ? (t.subpaso + Math.max(0, t.fraccion)) / Math.max(1, p.comandos?.length ?? 1) : 0;
    const total = Math.min(1, (t.actual + dentro) / n);
    $('procesar-barra').style.width = `${Math.round(total * 100)}%`;
    $('procesar-texto').textContent = [tr('Paso {i} de {n}: {paso}', { i: t.actual + 1, n, paso: p?.titulo ?? '' }), t.texto, `${Math.round(total * 100)} %`]
      .filter(Boolean).join(' · ');
  }

  function pintarReloj(t) {
    $('procesar-reloj').textContent = t ? duracion((t.fin ?? performance.now()) - t.inicio) : '';
  }

  function pintarRegistro(t) {
    const lineas = t?.lineas ?? [];
    $('procesar-log').replaceChildren(...lineas.map(lineaRegistro));
    $('procesar-lineas').textContent = lineas.length ? tr('({n} líneas)', { n: lineas.length }) : '';
  }

  function lineaRegistro(e) {
    const s = document.createElement('span');
    if (e.color) s.className = e.color;
    s.textContent = e.texto + '\n';
    return s;
  }

  const NOTAS = {
    fijas: tr('Alinea las fotos por las estrellas y las junta.'),
    trazas: tr('Sin alinear: queda el recorrido de las estrellas. Con trípode y sin pausas entre fotos.'),
    normal: tr('El tamaño de una foto. Los bordes que no están en todas tienen más ruido.'),
    recortar: tr('Solo la parte del cielo que está en todas las fotos.'),
    completo: tr('Todo lo que sale en alguna foto: más grande y con bordes negros.'),
  };
  $('apilado-rechazo').replaceChildren(...VALORES.rechazo.map((v) =>
    Object.assign(document.createElement('option'), { value: v, textContent: NOMBRES_RECHAZO[v] ?? '' })));

  function pintarApilado(enCurso) {
    for (const k of ['estrellas', 'usar', 'bordes', 'combinar'])
      for (const b of $(`apilado-${k}`).querySelectorAll('button')) {
        b.setAttribute('aria-pressed', String(b.dataset.valor === String(apilado[k])));
        b.disabled = enCurso || !ficha;
      }
    const resumen = resumirApilado(apilado);
    $('apilado-resumen').textContent = resumen && `— ${resumen}`;
    $('apilado-estrellas-nota').textContent = NOTAS[apilado.estrellas];
    $('apilado-bordes-nota').textContent = NOTAS[apilado.bordes];
    $('apilado-fijas').hidden = apilado.estrellas === 'trazas';
    const n = ficha?.recuento.lights ?? 0;
    $('apilado-usar-nota').textContent = apilado.usar < 100 && plan?.luces ? tr('— las {n} mejores de {total}', { n: plan.luces, total: n }) : '';
    $('apilado-rechazo-campo').hidden = apilado.combinar !== 'promedio';
    $('apilado-rechazo').value = apilado.rechazo;
    $('apilado-rechazo').disabled = enCurso || !ficha;
    const cual = apilado.rechazo === 'auto' && plan?.rechazo;
    $('apilado-rechazo').options[0].textContent = cual ? tr('Automático ({nombre})', { nombre: enFrase(cual) }) : tr('Automático');
    $('apilado-restablecer').hidden = !resumen;
    $('apilado-restablecer').disabled = enCurso;
  }

  function pintar() {
    const t = trabajo?.id === id ? trabajo : null;
    const ocupado = ocupadoPor();
    const motor = motorActual();
    const enCurso = t?.estado === 'en-curso';
    for (const b of $('procesar-camara').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.valor === camara));
      b.disabled = enCurso;
    }
    pintarApilado(enCurso);
    pintarResumen($('procesar-ajustes'), resumirAjustes(ajustes, motor?.hilosMaximos ?? null));
    $('procesar-ir-ajustes').hidden = enCurso;
    $('procesar-motivo').textContent = deducida && camara === deducida.camara ? `— ${deducida.motivo}` : deducida ? tr('— elegida a mano') : '';
    const avisos = plan?.error ? [plan.error] : [...plan?.avisos ?? []];
    const calibracion = ['darks', 'flats', 'biases'].some((x) => ficha?.recuento[x]);
    if (plan?.pasos && deducida?.jpeg && calibracion)
      avisos.push(tr('Las fotos son JPEG: el móvil ya les quitó ruido a su manera y la calibración corrige poco. Para aprovecharla, haz todas en RAW (DNG).'));
    $('procesar-avisos').hidden = !avisos.length;
    $('procesar-avisos').replaceChildren(...avisos.map((a) => Object.assign(document.createElement('li'), { textContent: a })));
    $('procesar-texto-script').textContent = plan?.texto ?? '';
    $('procesar-script').hidden = !plan?.texto;

    let motivo = null;
    if (!enDisco || (motor && motor.almacenamiento !== 'opfs'))
      motivo = tr('Procesar necesita guardar los archivos en el disco del navegador (OPFS), y este navegador no lo permite (¿navegación privada?).');
    else if (!motor) motivo = tr('Esperando a que arranque el motor de Siril…');
    else if (ocupado && !(t && enCurso)) motivo = tr('El motor está ocupado: {quien}. Espera a que termine.', { quien: ocupado.nombre });
    $('procesar-ocupado').hidden = !motivo;
    $('procesar-ocupado').textContent = motivo ?? '';
    $('procesar-empezar').disabled = Boolean(motivo) || enCurso || !plan?.pasos;
    $('procesar-empezar').hidden = enCurso;
    $('procesar-empezar').textContent = tr(t && !enCurso ? 'Procesar de nuevo' : 'Procesar');
    $('procesar-cancelar').hidden = !enCurso;
    $('procesar-cancelar').disabled = Boolean(t?.cancelando);

    pintarPasos();
    pintarProgreso(t);
    pintarReloj(t);
    const estado = $('procesar-estado');
    estado.hidden = !t || enCurso || t.estado === 'error';
    estado.dataset.estado = t?.estado ?? '';   // para las pruebas
    estado.textContent = !t ? '' : t.estado === 'terminado' ? tr('Terminado en {tiempo}.', { tiempo: duracion(t.fin - t.inicio) })
      : t.estado === 'cancelado' ? tr('Procesado cancelado. Lo que ya estaba hecho se borra al volver a procesar.') : '';
    $('procesar-error').hidden = t?.estado !== 'error';
    if (t?.estado === 'error') {
      pintarFallo('procesar', t.error);
    }
    pintarRegistro(t);
    $('procesar-resultado').hidden = t?.estado !== 'terminado';
    if (t?.estado === 'terminado') {
      $('procesar-datos').textContent = t.resultado.datos;
      pintarFuera(t);
      if ($('procesar-vista').src !== t.resultado.url) $('procesar-vista').src = t.resultado.url;
      for (const a of ['procesar-ver', 'procesar-ver-imagen']) $(a).href = `#/visor/${encodeURIComponent(id)}`;
    }
  }

  // ── abrir un proyecto ─────────────────────────────────────────────────────
  function rehacerPlan() {
    ajustes = leerAjustes();
    try {
      plan = generarScript({ tomas: ficha.recuento, camara, carpeta: `/opfs/proyectos/${id}`, ...opcionesApilado(apilado),
        ...opcionesScript(ajustes, motorActual()?.hilosMaximos ?? null) });
    } catch (e) {
      plan = { error: e.message };
    }
  }

  async function abrir() {
    const nuevo = parametroVista();
    // «listo» vale para este proyecto: al abrir otro se quita hasta tener su plan (G1b: la
    // prueba de la beta leía la cámara del proyecto anterior)
    delete $('procesar-pasos').dataset.listo;
    // y sin plan no se puede procesar: el anterior es de otro proyecto (cámara, pasos y carpeta) o
    // de antes de añadir fotos (E18c)
    const turno = ++apertura;
    plan = null;
    if (nuevo !== id) ({ id, ficha, deducida, camara } = { id: nuevo, ficha: null, deducida: null, camara: null });
    $('procesar-empezar').disabled = true;
    $('procesar-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    try {
      const f = await repo.obtener(nuevo);
      const luces = await repo.tomas(nuevo, 'lights');
      const bytes = (await Promise.all(TIPOS.map((t) => repo.tomas(nuevo, t.clave)))).flat().reduce((s, x) => s + x.tamaño, 0);
      if (turno !== apertura) return;
      ficha = f;
      $('procesar-nombre').textContent = f.nombre;
      $('procesar-tomas').textContent = `${TIPOS.map((t) => `${f.recuento[t.clave]} ${PLURAL[t.clave]}`).join(' · ')} · ${tamañoLegible(bytes)}`;
      document.title = `${APP} · ${tr('procesar')} ${f.nombre}`;
      if (trabajo?.id === id && trabajo.estado === 'en-curso') {
        // en curso: se ve tal cual (plan y cámara son los del trabajo)
        ({ camara, plan, deducida, ajustes, apilado } = trabajo);
      } else {
        // otra primera foto (o la primera de todas, si el proyecto estaba vacío): se deduce otra vez
        const de = luces[0]?.nombre ?? '';
        if (deducida?.de !== de) {
          const d = { ...await deducirCamara(repo, nuevo, luces), de };
          let guardado = null;
          try { guardado = JSON.parse(await almacen.leerTexto(`proyectos/${nuevo}/procesado.json`)); } catch { /* por defecto */ }
          if (turno !== apertura) return;
          if (!deducida) apilado = limpiarApilado(guardado?.apilado);   // las del proyecto, al entrar en él
          deducida = d;
          camara = d.camara;
        }
        rehacerPlan();
      }
    } catch (e) {
      if (turno !== apertura) return;
      ficha = null;
      plan = { error: e.codigo === 'no-existe' ? tr('Ese proyecto ya no existe.') : tr('No se pudo abrir: {error}', { error: e.message }) };
      $('procesar-nombre').textContent = tr('Proyecto no encontrado');
      $('procesar-tomas').textContent = '';
    }
    pintar();
    $('procesar-pasos').dataset.listo = 'si';
  }

  // ── procesar ──────────────────────────────────────────────────────────────
  async function ejecutar(motor, t, linea) {
    const r = await motor.ejecutar(linea);
    // cancelar justo cuando el comando acaba: Siril responde «ok», pero no hay que seguir
    if (r.estado !== 'ok' || t.cancelando) throw new FalloPaso(linea, r, r.estado === 'cancelado' || t.cancelando);
    return r;
  }

  async function procesar() {
    const motor = motorActual();
    if (!plan?.pasos || !motor) return;
    const t = {
      id, nombre: ficha.nombre, camara, plan, deducida, ajustes, apilado, estado: 'en-curso', inicio: performance.now(), fin: null,
      pasos: pasosDe(null), actual: 0, subpaso: 0, fraccion: 0, texto: '', lineas: [],
      cancelando: false, error: null, resultado: null,
    };
    const dueño = {
      nombre: tr('procesando «{nombre}»', { nombre: t.nombre }),
      registro: (e) => {
        t.lineas.push(e);
        if (t.lineas.length > MAX_LINEAS) t.lineas.shift();
        if (!visible(t)) return;
        const pre = $('procesar-log');
        pre.append(lineaRegistro(e));
        while (pre.childNodes.length > MAX_LINEAS) pre.firstChild.remove();
        pre.scrollTop = pre.scrollHeight;
        $('procesar-lineas').textContent = tr('({n} líneas)', { n: t.lineas.length });
      },
      progreso: (e) => {
        t.fraccion = e.fraccion;
        if (e.texto) t.texto = e.texto.trim();
        if (visible(t)) { pintarProgreso(t); pintarPasos(); }
      },
    };
    if (!ocupar(dueño)) { pintar(); return; }
    if (trabajo?.resultado?.url) URL.revokeObjectURL(trabajo.resultado.url);
    trabajo = t;
    reloj = setInterval(() => { if (visible(t)) pintarReloj(t); }, 1000);
    pintar();
    const c = `/opfs/proyectos/${t.id}`;
    let alineadas = null, apiladas = null, dim = null, secuencia = null;
    try {
      // lo de un procesado anterior estorba (secuencias con otro número de tomas)
      for (const r of ['process', 'masters', 'resultado.fit', 'vista.jpg']) await motor.borrar(`${c}/${r}`).catch(() => {});
      await espacioLibre(motor);   // lo que queda en el disco del navegador, para Siril (E14)
      for (const [i, p] of t.pasos.entries()) {
        Object.assign(t, { actual: i, subpaso: 0, fraccion: 0, texto: '' });
        p.estado = 'activa';
        const t0 = performance.now();
        if (visible(t)) pintar();
        if (p.id === 'vista') {
          // vista previa estirada (el resultado es lineal y se vería casi negro)
          p.comandos = ['load resultado', 'autostretch', 'savejpg vista 90', 'close'];
          const carga = await ejecutar(motor, t, p.comandos[0]);
          const m = carga.registro.map((e) => /(\d+)x(\d+) pixels/.exec(e.texto)).find(Boolean);
          dim = m ? [Number(m[1]), Number(m[2])] : null;
          if (dim && Math.max(...dim) > MAX_VISTA) p.comandos.splice(2, 0, `resample -maxdim=${MAX_VISTA}`);
          for (const [j, linea] of p.comandos.entries()) {
            if (j === 0) continue;
            Object.assign(t, { subpaso: j, fraccion: 0 });
            await ejecutar(motor, t, linea);
          }
          const jpg = await motor.leer(`${c}/vista.jpg`);
          t.resultado = { url: URL.createObjectURL(new Blob([jpg], { type: 'image/jpeg' })) };
        } else {
          for (const [j, linea] of p.comandos.entries()) {
            Object.assign(t, { subpaso: j, fraccion: 0 });
            const r = await ejecutar(motor, t, linea);
            if (linea.startsWith('register ')) {
              const m = r.registro.map((e) => /Total: (\d+) failed, (\d+) registered/.exec(e.texto)).find(Boolean);
              if (m) alineadas = Number(m[2]);
              secuencia = linea.split(' ')[1];
            }
            if (p.id === 'apilar') {
              const m = r.registro.map((e) => /Integration of (\d+) images/.exec(e.texto)).find(Boolean);
              if (m) apiladas = Number(m[1]);
              if (secuencia) t.fuera = await leerFuera(motor, `${c}/process`, secuencia, apiladas);
            }
          }
        }
        p.estado = 'hecha';
        p.ms = performance.now() - t0;
      }
      if (t.ajustes.borrarIntermedios) await motor.borrar(`${c}/process`).catch(() => {});
      t.estado = 'terminado';
      t.fin = performance.now();
      const luces = ficha?.recuento.lights ?? '?';
      t.resultado.datos = [dim ? `${dim[0]}×${dim[1]} px` : null,
        alineadas !== null ? tr('{a} de {n} luces alineadas', { a: alineadas, n: luces }) : tr('{n} luces', { n: luces }),
        apiladas !== null && apiladas < (alineadas ?? luces) ? tr('{n} apiladas', { n: apiladas }) : null,
        tr('en {tiempo}', { tiempo: duracion(t.fin - t.inicio) })].filter(Boolean).join(' · ');
    } catch (e) {
      const p = t.pasos[t.actual];
      if (e.cancelado) {
        t.estado = 'cancelado';
        p.estado = 'cancelada';
      } else {
        t.estado = 'error';
        p.estado = 'fallo';
        // lo útil del registro: las líneas en rojo, y si no hay, las últimas
        const reg = e.registro ?? [];
        const rojas = reg.filter((x) => x.color === 'red' || x.color === 'rojo').map((x) => x.texto);
        t.error = {
          titulo: tr('Falló el paso «{paso}»: {error}.', { paso: p.titulo, error: e.message }),
          ayuda: ayudaFallo({ mensaje: e.message, registro: reg, almacenamiento: motor.almacenamiento }),
          detalle: (rojas.length ? rojas : reg.slice(-6).map((x) => x.texto)).slice(-6).join('\n'),
        };
      }
      t.fin = performance.now();
    } finally {
      clearInterval(reloj);
      soltar(dueño);
      if (visible(t)) pintar();
    }
  }

  /** Las fotos que no entraron (E18b). Es solo información: si no se puede leer, no se dice. */
  async function leerFuera(motor, carpeta, secuencia, apiladas) {
    const texto = async (f) => new TextDecoder().decode(await motor.leer(`${carpeta}/${f}`));
    try {
      return fotosFuera(await texto(`${secuencia}_.seq`), await texto('light_conversion.txt'), apiladas);
    } catch {
      return null;
    }
  }

  function pintarFuera(t) {
    const { sinAlinear = [], peores = [] } = t?.fuera ?? {};
    const n = sinAlinear.length + peores.length;
    $('procesar-fuera').hidden = !n;
    if (!n) return;
    $('procesar-fuera-titulo').textContent = tn(n, '1 foto se quedó fuera', '{n} fotos se quedaron fuera');
    const grupo = (texto, nombres) => {
      if (!nombres.length) return [];
      const ul = document.createElement('ul');
      ul.append(...nombres.map((x) => Object.assign(document.createElement('li'), { textContent: x })));
      return [Object.assign(document.createElement('p'), { textContent: texto }), ul];
    };
    $('procesar-fuera-lista').replaceChildren(
      ...grupo(tr('Siril no pudo alinearlas: pocas estrellas, nubes o mucho movimiento.'), sinAlinear),
      ...grupo(tr('Descartadas por calidad, de peor a mejor. Lo cambias en «Fotos que se usan».'), peores));
  }

  function cancelar() {
    if (trabajo?.estado !== 'en-curso') return;
    trabajo.cancelando = true;
    motorActual()?.cancelar();
    pintar();
  }

  async function bajar() {
    const motor = motorActual();
    const datos = await motor.leer(`/opfs/proyectos/${trabajo.id}/resultado.fit`);
    const url = URL.createObjectURL(new Blob([datos], { type: 'image/fits' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nombreDescarga(trabajo.nombre, 'fit') });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ── enlazar ───────────────────────────────────────────────────────────────
  /** Tras cambiar la cámara o el apilado. Un trabajo terminado ya no corresponde a lo que se ve. */
  function cambiado() {
    rehacerPlan();
    if (trabajo?.id === id && trabajo.estado !== 'en-curso') trabajo = null;
    pintar();
  }
  function ponerApilado(nuevo) {
    if (!ficha || (trabajo?.id === id && trabajo.estado === 'en-curso')) return;
    apilado = limpiarApilado(nuevo);
    almacen.escribir(`proyectos/${id}/procesado.json`, JSON.stringify({ version: 1, apilado }, null, 1)).catch(() => {});
    cambiado();
  }
  $('procesar-camara').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-valor]');
    if (!b || !ficha) return;
    camara = b.dataset.valor;
    cambiado();
  });
  for (const k of ['estrellas', 'usar', 'bordes', 'combinar'])
    $(`apilado-${k}`).addEventListener('click', (e) => {
      const v = e.target.closest('button[data-valor]')?.dataset.valor;
      if (v) ponerApilado({ ...apilado, [k]: k === 'usar' ? Number(v) : v });
    });
  $('apilado-rechazo').addEventListener('change', (e) => ponerApilado({ ...apilado, rechazo: e.target.value }));
  $('apilado-restablecer').addEventListener('click', () => ponerApilado(APILADO_DEFECTO));
  $('procesar-empezar').addEventListener('click', procesar);
  $('procesar-cancelar').addEventListener('click', cancelar);
  $('procesar-bajar').addEventListener('click', bajar);
  alCambiar(() => {
    if (vistaActual() !== 'procesar') return;
    // al llegar el motor se saben sus hilos (setcpu del plan, E13)
    if ($('procesar-pasos').dataset.listo && ficha && !(trabajo?.id === id && trabajo.estado === 'en-curso')) rehacerPlan();
    pintar();
  });
  alAbrir('procesar', abrir);
  if (vistaActual() === 'procesar') abrir();
}
