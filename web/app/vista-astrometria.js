// vista-astrometria.js — resolver la placa del resultado (G2b).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/astrometria/<id>. Siril (platesolve, con los catálogos de G1 y sin conexión) averigua qué
// parte del cielo es el resultado del proyecto. Necesita:
//   - un objeto cerca del centro (objetos.js: Messier, estrellas, constelaciones…), a menos de
//     unos 10° del centro de verdad;
//   - la focal equivalente en 35 mm: la del EXIF de la primera toma de luz (exif.js) o la de la
//     cámara elegida (CAMARAS de astrometria.js).
// Los pasos salen de planResolver (uno, o dos con campos de más de 25°). La solución (y el WCS
// leído del FITS que guarda Siril) queda en astrometria.json del proyecto, para las anotaciones
// de G2c. El FITS resuelto (los mismos píxeles más el WCS en la cabecera) reemplaza a
// resultado.fit, como hace Siril en el escritorio: así Editar puede correr pcc (G3b).
import { APP } from './nombre.js';
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { CAMARAS, planResolver, pasoFinal, leerSolucion, leerWcs, textoCoordenadas } from './astrometria.js';
import { buscarObjetos, objetoPorClave } from './objetos.js';
import { datosCamara } from './exif.js';
import { estadoCatalogos, comandosCatalogos } from './catalogos.js';
import { cabeceraFits } from './clasificar.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { pintarFallo } from './errores.js';
import { t, idioma } from './idioma.js';

const ARCHIVO = 'astrometria.json';
const TEMPORAL = 'astrometria-resuelta';
const NOMBRES_CAMARA = { 'gran-angular': t('Gran angular (0,6×)'), principal: t('Principal (1×)'), tele3: t('Tele 3×'), tele5: t('Tele 5×') };
const ZOOM = { 'gran-angular': t('0,6×'), principal: '1×', tele3: '3×', tele5: '5×' };
const TIPOS = { messier: t('Objeto Messier'), estrella: t('Estrella'), constelacion: t('Constelación'), otro: t('Objeto') };

/** Distancia angular en grados. */
export function separacion(r1, d1, r2, d2) {
  const R = Math.PI / 180;
  const c = Math.sin(d1 * R) * Math.sin(d2 * R) + Math.cos(d1 * R) * Math.cos(d2 * R) * Math.cos((r1 - r2) * R);
  return Math.acos(Math.min(1, Math.max(-1, c))) / R;
}

export function iniciarAstrometria(almacen) {
  const $ = (x) => document.getElementById(x);
  const repo = new Proyectos(almacen);
  const vista = document.querySelector('.vista[data-vista="astrometria"]');
  const num = (x, d = 1) => Number(x).toLocaleString(idioma() === 'en' ? 'en' : 'es', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
  let id = null;
  let ficha = null;
  let generacion = 0;
  let tamano = null;        // [ancho, alto] de resultado.fit
  let objeto = null;        // el elegido (ficha de objetos.js)
  let focal35 = null;
  let exif = null;          // datosCamara() de la primera toma de luz
  let catalogos = null;     // estadoCatalogos()
  let guardado = null;      // astrometria.json
  let resolviendo = false;
  let estado = '';
  let error = null;         // {titulo, detalle, ayuda}
  const dueño = { nombre: '', registro: () => {}, progreso: () => {} };
  const visible = () => vistaActual() === 'astrometria';
  const carpeta = () => `/opfs/proyectos/${id}`;

  // ── pintar ────────────────────────────────────────────────────────────────
  function pintarSugerencias() {
    const lista = buscarObjetos($('astrometria-buscar').value, { idioma: idioma(), max: 6 });
    $('astrometria-sugerencias').replaceChildren(...lista.map((o) => {
      const li = document.createElement('li');
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      b.dataset.clave = o.clave;
      const nombre = Object.assign(document.createElement('span'), { textContent: o.titulo });
      nombre.translate = false;
      const detalle = Object.assign(document.createElement('small'), { textContent: [TIPOS[o.tipo], ...o.otros.slice(0, 3)].join(' · ') });
      b.append(nombre, detalle);
      li.append(b);
      return li;
    }));
  }

  function pintarCamaras() {
    $('astrometria-camaras').replaceChildren(...CAMARAS.map((c) => {
      // como en la app de cámara del móvil: 0,6×, 1×, 3×, 5×
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: ZOOM[c.clave] });
      b.dataset.focal = c.focal35;
      b.title = `${NOMBRES_CAMARA[c.clave] ?? c.nombre} · ${t('{n} mm equivalentes', { n: c.focal35 })}`;
      b.setAttribute('aria-label', b.title);
      return b;
    }));
  }

  function filaDato(dt, dd) {
    return [Object.assign(document.createElement('dt'), { textContent: dt }), Object.assign(document.createElement('dd'), { textContent: dd })];
  }

  function pintar() {
    if (!visible()) return;
    const el = $('astrometria-elegido');
    el.hidden = !objeto;
    if (objeto) {
      el.replaceChildren(document.createTextNode(t('Centro aproximado: {objeto}', { objeto: objeto.titulo })),
        Object.assign(document.createElement('small'), { textContent: textoCoordenadas(objeto.ra, objeto.dec) }));
    }
    for (const b of $('astrometria-camaras').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.focal) === focal35));
    if (document.activeElement !== $('astrometria-focal')) $('astrometria-focal').value = focal35 ?? '';
    $('astrometria-exif').textContent = exif?.focal35
      ? t('Según la foto ({modelo}): {n} mm equivalentes.', { modelo: exif.modelo ?? t('sin modelo'), n: exif.focal35 })
      : t('La foto no dice su focal: elige la cámara con la que la sacaste.');

    const sinCatalogos = catalogos && !catalogos.instalados;
    $('astrometria-catalogos').hidden = !sinCatalogos;
    const otro = ocupadoPor() && ocupadoPor() !== dueño ? ocupadoPor() : null;
    const motor = motorActual();
    $('astrometria-ocupado').hidden = !otro && !!motor;
    $('astrometria-ocupado').textContent = otro ? t('El motor está ocupado ({tarea}). Puedes resolver cuando termine.', { tarea: otro.nombre })
      : t('El motor de Siril todavía está arrancando…');
    $('astrometria-resolver').disabled = resolviendo || !objeto || !(focal35 > 0) || !tamano || sinCatalogos || !catalogos || !!otro || !motor;
    $('astrometria-resolver').textContent = guardado?.solucion ? t('Resolver otra vez') : t('Resolver');
    $('astrometria-estado').textContent = estado;

    $('astrometria-error').hidden = !error;
    if (error) pintarFallo('astrometria', error, { almacenamiento: motor?.almacenamiento });

    const s = guardado?.solucion;
    $('astrometria-solucion').hidden = !s || resolviendo;
    if (s) {
      const filas = [
        filaDato(t('Centro'), textoCoordenadas(s.ra, s.dec)),
        filaDato(t('Escala'), t('{n}″ por píxel', { n: num(s.segundos, 2) })),
        filaDato(t('Campo'), `${num(s.campo[0])}° × ${num(s.campo[1])}°`),
        filaDato(t('Giro del norte'), `${num(s.giro)}°`),
      ];
      const o = guardado.objeto && objetoPorClave(guardado.objeto, idioma());
      if (o) filas.push(filaDato(t('Partiendo de'), t('{objeto}, a {n}° del centro', { objeto: o.titulo, n: num(separacion(o.ra, o.dec, s.ra, s.dec)) })));
      if (guardado.desactualizada) filas.push(filaDato(t('Aviso'), t('El resultado cambió después: vuelve a resolverlo.')));
      $('astrometria-solucion').replaceChildren(...filas.flat());
    }
    let comandos = '';
    try {
      if (objeto && focal35 > 0 && tamano) {
        const p = planResolver({ ruta: `${carpeta()}/resultado.fit`, ancho: tamano[0], alto: tamano[1], focal35, ra: objeto.ra, dec: objeto.dec, salida: `${carpeta()}/${TEMPORAL}` });
        comandos = [...(catalogos?.marca ? comandosCatalogos(catalogos.marca) : []), ...p.pasos.map((x, i) => x?.script
          ?? t('# paso {n}: la foto entera, con el centro que dé el paso anterior', { n: i + 1 }))].join('\n');
      }
    } catch { /* sin plan */ }
    $('astrometria-comandos').textContent = comandos;
  }

  // ── resolver ──────────────────────────────────────────────────────────────
  async function ejecutar(motor, linea) {
    const r = await motor.ejecutar(linea);
    const registro = (r.registro ?? []).map((x) => x.texto ?? String(x));
    if (r.estado !== 'ok' && !/^platesolve\b/.test(linea)) {
      const e = new Error(t('Siril no pudo ejecutar «{linea}»', { linea }));
      e.detalle = registro.slice(-6).join('\n');
      throw e;
    }
    return registro;
  }

  async function resolver() {
    if (!objeto || !(focal35 > 0) || !tamano || !catalogos?.marca) return;
    const motor = motorActual();
    if (!motor || motor.almacenamiento !== 'opfs') return;
    dueño.nombre = t('astrometría de «{nombre}»', { nombre: ficha?.nombre ?? '' });
    if (!ocupar(dueño)) { pintar(); return; }
    const gen = generacion;
    const elegido = objeto, focal = focal35;
    resolviendo = true;
    error = null;
    const t0 = performance.now();
    try {
      const plan = planResolver({ ruta: `${carpeta()}/resultado.fit`, ancho: tamano[0], alto: tamano[1], focal35: focal,
        ra: elegido.ra, dec: elegido.dec, salida: `${carpeta()}/${TEMPORAL}` });
      for (const c of comandosCatalogos(catalogos.marca)) await ejecutar(motor, c);
      let paso = plan.pasos[0];
      let sol = null;
      for (let i = 0; i < plan.pasos.length; i++) {
        estado = plan.pasos.length === 1 ? t('Buscando las estrellas del catálogo en la foto…')
          : i === 0 ? t('Paso 1 de 2: buscando el campo en el centro de la foto…') : t('Paso 2 de 2: resolviendo la foto entera…');
        pintar();
        const registro = [];
        for (const linea of paso.script.split('\n')) registro.push(...await ejecutar(motor, linea));
        sol = leerSolucion(registro);
        if (sol.error) {
          const e = new Error(t('No se encontró qué parte del cielo es.'));
          e.ayuda = t('Comprueba que {objeto} esté cerca del centro de la foto (a menos de unos 10°) y que la cámara sea la de la foto. Con pocas estrellas (nubes, Luna, mucha luz de ciudad) cuesta más.', { objeto: elegido.titulo });
          const lineas = registro.filter((x) => /stars|solv|catalog/i.test(x) && !/^(>|Running command)/.test(x)).slice(-5);
          e.detalle = (lineas.some((x) => x.includes(sol.error)) ? lineas : [...lineas, sol.error]).join('\n');
          throw e;
        }
        if (i + 1 < plan.pasos.length) paso = pasoFinal(plan, sol);
      }
      await ejecutar(motor, 'close');
      const ruta = `proyectos/${id}/${TEMPORAL}.fit`;
      const bytes = await almacen.leer(ruta);
      const wcs = leerWcs(new TextDecoder('latin1').decode(bytes.slice(0, 2880 * 12)));
      if (!wcs) {
        await almacen.borrar(ruta).catch(() => {});
        throw new Error(t('Siril resolvió la foto pero no guardó la astrometría.'));
      }
      // El resuelto pasa a ser el resultado (mismos píxeles, con el WCS para pcc).
      await almacen.borrar(`proyectos/${id}/resultado.fit`);
      await almacen.mover(ruta, `proyectos/${id}/resultado.fit`);
      const resultado = await almacen.archivo(`proyectos/${id}/resultado.fit`).catch(() => null);
      const datos = {
        version: 1, fecha: new Date().toISOString(), objeto: elegido.clave, focal35: focal, tamano,
        resultadoModificado: resultado?.lastModified ?? null, ms: Math.round(performance.now() - t0),
        solucion: { ra: sol.ra, dec: sol.dec, segundos: sol.segundos, giro: sol.giro,
          campo: tamano.map((x) => (x * sol.segundos) / 3600) },
        wcs,
      };
      await almacen.escribir(`proyectos/${id}/${ARCHIVO}`, JSON.stringify(datos, null, 1));
      if (gen === generacion) {
        guardado = datos;
        estado = t('Resuelta en {s} s. Guardada en el proyecto.', { s: num(datos.ms / 1000) });
      }
    } catch (e) {
      if (gen === generacion) {
        estado = '';
        error = { titulo: e.message, detalle: e.detalle ?? '', ...(e.ayuda ? { ayuda: e.ayuda } : {}) };
      }
      await motor.ejecutar('close').catch(() => {});
    } finally {
      resolviendo = false;
      soltar(dueño);
      pintar();
    }
  }

  // ── eventos ───────────────────────────────────────────────────────────────
  $('astrometria-buscar').addEventListener('input', pintarSugerencias);
  $('astrometria-sugerencias').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-clave]');
    if (!b) return;
    objeto = objetoPorClave(b.dataset.clave, idioma());
    $('astrometria-buscar').value = '';
    pintarSugerencias();
    error = null;
    pintar();
  });
  $('astrometria-camaras').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-focal]');
    if (!b) return;
    focal35 = Number(b.dataset.focal);
    pintar();
  });
  $('astrometria-focal').addEventListener('input', (ev) => {
    const v = Number(ev.target.value);
    focal35 = v >= 5 && v <= 3000 ? v : null;
    pintar();
  });
  $('astrometria-resolver').addEventListener('click', resolver);

  // ── abrir ─────────────────────────────────────────────────────────────────
  function sinResultado(texto, conEnlace) {
    vista.dataset.sinResultado = 'si';
    $('astrometria-vacio').hidden = false;
    $('astrometria-vacio-texto').textContent = texto;
    $('astrometria-ir-procesar').hidden = !conEnlace;
  }

  async function camaraDeLaFoto() {
    try {
      const luces = await repo.tomas(id, 'lights');
      const primera = luces[0];
      return primera ? await datosCamara(await repo.archivoToma(id, 'lights', primera.nombre ?? primera)) : null;
    } catch {
      return null;
    }
  }

  async function abrir() {
    const gen = ++generacion;
    const nuevo = parametroVista();
    $('astrometria-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('astrometria-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    vista.dataset.mirando = 'si';
    delete vista.dataset.sinResultado;
    $('astrometria-vacio').hidden = true;
    if (nuevo !== id) {
      objeto = null; focal35 = null; exif = null; guardado = null; tamano = null; error = null; estado = '';
      $('astrometria-buscar').value = '';
      pintarSugerencias();
    }
    id = nuevo;
    try {
      ficha = await repo.obtener(id);
    } catch (e) {
      if (gen !== generacion) return;
      ficha = null;
      $('astrometria-nombre').textContent = t('Proyecto no encontrado');
      sinResultado(e.codigo === 'no-existe' ? t('Ese proyecto ya no existe.') : t('No se pudo abrir: {error}', { error: e.message }), false);
      delete vista.dataset.mirando;
      return;
    }
    $('astrometria-nombre').textContent = ficha.nombre;
    document.title = `${APP} · ${t('astrometría')} ${ficha.nombre}`;
    const resultado = await almacen.archivo(`proyectos/${id}/resultado.fit`).catch(() => null);
    if (gen !== generacion) return;
    if (!resultado) {
      sinResultado(t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás resolver su astrometría.'), true);
      delete vista.dataset.mirando;
      return;
    }
    const cab = await cabeceraFits(resultado).catch(() => null);
    const [datosExif, cats, previo] = await Promise.all([
      camaraDeLaFoto(),
      estadoCatalogos(almacen).catch(() => ({ instalados: false, motivo: 'no' })),
      almacen.leerTexto(`proyectos/${id}/${ARCHIVO}`).then(JSON.parse).catch(() => null),
    ]);
    if (gen !== generacion) return;
    tamano = cab && Number(cab.NAXIS1) > 0 ? [Number(cab.NAXIS1), Number(cab.NAXIS2)] : null;
    exif = datosExif;
    catalogos = cats;
    guardado = previo;
    if (guardado) guardado.desactualizada = guardado.resultadoModificado != null && guardado.resultadoModificado !== resultado.lastModified;
    if (!objeto && guardado?.objeto) objeto = objetoPorClave(guardado.objeto, idioma());
    if (!focal35) focal35 = guardado?.focal35 ?? exif?.focal35 ?? null;
    pintar();
    delete vista.dataset.mirando;
  }

  pintarCamaras();
  alCambiar(() => pintar());
  alAbrir('astrometria', abrir);
  if (vistaActual() === 'astrometria') abrir();
}
