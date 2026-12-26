// vista-consola.js — consola de Siril y editor de scripts (H4).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/consola/<id> trabaja en la carpeta de un proyecto; #/consola, en la de la página Apilar.
//   - Script: se revisa entero antes de empezar (consola.js) y se ejecuta línea a línea en el motor,
//     como siril-cli: para en el primer fallo y al acabar vuelve a la carpeta de trabajo.
//   - Consola: un comando cada vez; la imagen cargada y la carpeta siguen de uno a otro.
//   - El motor lo comparten todas las pantallas. Cuando lo toma otra, la consola suelta lo suyo:
//     cierra la imagen y devuelve los ajustes que hayan cambiado sus comandos (setext, set16bits…).
//   - Los scripts guardados están en scripts/ (OPFS); lo que se escribe, en localStorage.
//   - Si un script deja resultado.fit, se prepara vista.jpg: el visor y Editar lo ven como si
//     viniera de «Procesar».
import { APP } from './nombre.js';
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual, ir } from './vistas.js';
import { leerScript, revisarScript, problema, partirLinea, buscarComando, completar, prefijoComun, Historial, leerAjustesSiril,
  restaurarAjustes, cambiaAjustes, nombreScript, esFin } from './consola.js';
import { RESUMEN_ES } from './comandos-es.js';
import { generarScript } from './script-siril.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar, enSilencio } from './motor-compartido.js';
import { deducirCamara, nombreDescarga, duracion } from './vista-procesar.js';
import { tamañoLegible } from './vista-proyectos.js';
import { espacioLibre } from './ajustes.js';
import { fitsMascara } from './mascara.js';
import { pintarFallo } from './errores.js';
import { t, tn, idioma } from './idioma.js';

const MAX_LINEAS = 3000;      // de la consola
const MAX_VISTA = 4096;       // vista.jpg, como en Procesar
const MAX_SUGERENCIAS = 12;
const CLAVE = 'siril-consola';
const MINIMA = '.consola.fit';   // imagen de 8×8, para poder quitar la selección
const IMAGEN = /\.(jpe?g|png)$/i;

const guardado = (k) => { try { return JSON.parse(localStorage.getItem(`${CLAVE}-${k}`)); } catch { return null; } };
const recordar = (k, v) => { try { localStorage.setItem(`${CLAVE}-${k}`, JSON.stringify(v)); } catch { /* sin localStorage */ } };

class Fallo extends Error {
  constructor(l, r) {
    super(l.texto);
    Object.assign(this, { linea: l, registro: r.registro ?? [], cancelado: r.estado === 'cancelado' });
  }
}

export function iniciarConsola(almacen) {
  const $ = (x) => document.getElementById(x);
  const repo = new Proyectos(almacen);
  const historial = new Historial(guardado('historial'));
  let comandos = [];           // se cargan al abrir la vista
  let id = '';                 // proyecto de la carpeta de trabajo ('': la de Apilar)
  let nombreProyecto = '';
  let abierto = null;          // script guardado que está en el editor
  let anterior = null;         // {texto, abierto} de antes de abrir otro
  let corriendo = null;        // {esScript, actual, total, fraccion, texto, cancelando}
  let marcas = new Map();      // línea → 'activa' | 'hecha' | 'fallo'
  let sesion = null;           // {carpeta, dir, antes, hilos, deshacer, seleccion}: lo que Siril tiene de la consola
  let archivos = [];           // de la carpeta actual, para completar
  let opciones = [];           // sugerencias a la vista
  let listando = 0;
  let urlImagen = null;
  let nHechos = 0;             // comandos de la consola terminados, para las pruebas
  let reemplazar = null;       // nombre que ya existe y se pidió guardar una vez

  const dueño = {
    nombre: t('ejecutando comandos en la consola'),
    registro: (e) => escribir(e),
    progreso: (e) => {
      if (!corriendo) return;
      corriendo.fraccion = e.fraccion;
      if (e.texto) corriendo.texto = e.texto.trim();
      pintarProgreso();
    },
  };
  const conOpfs = () => motorActual()?.almacenamiento === 'opfs';
  const carpeta = () => (id && conOpfs() ? `/opfs/proyectos/${id}` : motorActual()?.carpeta);
  const enAlmacen = (dir) => (dir?.startsWith('/opfs/') ? dir.slice(6) : null);
  const texto = () => $('consola-texto').value;

  // ── consola: lo que se ve ─────────────────────────────────────────────────
  function escribir(e, clase = e.color) {
    const s = String(e.texto ?? e).trimEnd();
    if (/^Running command: /.test(s)) return;   // ya está escrito el comando
    const pre = $('consola-log');
    const abajo = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30;
    const linea = document.createElement('span');
    if (clase) linea.className = clase;
    // cada comando va suelto al motor, y para él siempre es la línea 1
    linea.textContent = `${corriendo?.esScript && corriendo.actual ? s.replace(/^Error in line 1 /, `Error in line ${corriendo.actual} `) : s}\n`;
    pre.append(linea);
    while (pre.childNodes.length > MAX_LINEAS) pre.firstChild.remove();
    if (abajo) pre.scrollTop = pre.scrollHeight;
  }

  function resumen(nombre) {
    const c = buscarComando(nombre, comandos);
    if (!c) return null;
    const suyo = c[4].split('\n')[0].replace(/(?<=[a-z)]\.)\s.*$/, '');
    return { uso: c[2], texto: (idioma() === 'es' && RESUMEN_ES[c[0]]) || suyo };
  }

  /** Bajo el editor y bajo la consola: qué hace el comando de la línea y cómo se usa. */
  function pintarAyuda(el, linea) {
    const nombre = linea.trim().startsWith('#') ? null : partirLinea(linea)[0];
    const r = nombre && resumen(nombre);
    el.replaceChildren();
    if (!r) return;
    const uso = Object.assign(document.createElement('code'), { textContent: r.uso });
    uso.translate = false;
    el.append(`${r.texto}. `.replace(/\.\. $/, '. '), uso);
  }

  function pintarNumeros() {
    const n = texto().split('\n').length;
    const caja = $('consola-numeros');
    while (caja.childNodes.length > n) caja.lastChild.remove();
    while (caja.childNodes.length < n) caja.append(Object.assign(document.createElement('span'), { textContent: String(caja.childNodes.length + 1) }));
    for (const [i, s] of [...caja.children].entries()) {
      const m = marcas.get(i + 1);
      if (m) s.dataset.estado = m;
      else delete s.dataset.estado;
    }
    caja.scrollTop = $('consola-texto').scrollTop;
  }

  function pintarProgreso() {
    const c = corriendo;
    $('consola-progreso').hidden = !c;
    if (!c) return;
    const dentro = Math.max(0, c.fraccion ?? 0);
    $('consola-barra').style.width = `${((c.hechas + dentro) / Math.max(1, c.total) * 100).toFixed(1)}%`;
    $('consola-texto-progreso').textContent = c.cancelando ? t('Cancelando…')
      : [c.esScript ? t('Línea {n}', { n: c.actual }) : null, c.texto].filter(Boolean).join(' · ');
  }

  function pintar() {
    const motor = motorActual(), otro = ocupadoPor() && ocupadoPor() !== dueño ? ocupadoPor() : null;
    const motivo = !motor ? t('Esperando a que arranque el motor de Siril…')
      : id && !conOpfs() ? t('Trabajar en un proyecto necesita el disco del navegador (OPFS), y este navegador no lo permite (¿navegación privada?).')
        : otro ? t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre }) : null;
    $('consola-ocupado').hidden = !motivo;
    $('consola-ocupado').textContent = motivo ?? '';
    const parado = Boolean(motivo || corriendo);
    $('consola-ejecutar').disabled = parado || !leerScript(texto()).some((l) => !l.comentario);
    $('consola-enviar').disabled = parado;
    $('consola-preparar').disabled = parado;
    $('consola-cancelar').hidden = !corriendo;
    $('consola-cancelar').disabled = Boolean(corriendo?.cancelando);
    $('consola-carpeta').disabled = Boolean(corriendo);
    $('consola-abrir').disabled = Boolean(corriendo);
    $('consola-importar').disabled = Boolean(corriendo);
    $('consola-recuperar').hidden = !anterior || Boolean(corriendo);
    $('consola-texto').readOnly = Boolean(corriendo?.esScript);
    $('consola-borrar').hidden = !abierto;
    pintarProgreso();
    pintarNumeros();
  }

  const decir = (el, x) => { $(el).hidden = !x; $(el).textContent = x ?? ''; };
  function limpiarResultado() {
    marcas = new Map();
    decir('consola-estado', null);
    for (const x of ['consola-error', 'consola-archivos', 'consola-problemas']) $(x).hidden = true;
  }

  // ── motor ─────────────────────────────────────────────────────────────────
  const callado = (motor, linea) => enSilencio(() => motor.ejecutar(linea));

  /** Lo que Siril tiene puesto antes de tocar nada, para poder dejarlo igual. */
  async function abrirSesion(motor) {
    const c = carpeta();
    if (sesion && sesion.carpeta !== c) cerrarSesion(false);
    if (!sesion) {
      const antes = leerAjustesSiril((await callado(motor, 'get -a')).registro ?? []);
      const hilos = (await motor.memoria().catch(() => null))?.hilos ?? null;
      const r = await callado(motor, `cd ${c}`);
      if (r.estado !== 'ok') throw new Fallo({ n: 0, texto: `cd ${c}` }, r);
      sesion = { carpeta: c, dir: c, antes, hilos, deshacer: [], seleccion: false };
    }
    return sesion;
  }

  /** Suelta el motor como estaba. No espera: lo que mande otra pantalla va detrás en la cola. */
  function cerrarSesion(avisar = true) {
    const motor = motorActual(), s = sesion;
    if (!s || !motor) return;
    sesion = null;
    const lineas = [...(s.seleccion ? [`load ${motor.carpeta}/${MINIMA}`, 'boxselect -clear'] : []), 'close', ...s.deshacer];
    enSilencio(() => Promise.all(lineas.map((l) => motor.ejecutar(l)))).catch(() => {});
    if (avisar) escribir(t('Otra pantalla usó el motor: la imagen se cerró y los ajustes volvieron a los de antes.'), 'salmon');
  }

  async function mandar(motor, l) {
    const palabras = partirLinea(l.texto);
    const orden = palabras[0].toLowerCase();
    const r = await motor.ejecutar(l.texto);
    for (const e of r.registro ?? []) {
      const m = /Setting CWD \(Current Working Directory\) to '(.*)'/.exec(e.texto);
      if (m) sesion.dir = m[1];
    }
    if (orden === 'cd' && !(r.registro ?? []).some((e) => /Setting CWD/.test(e.texto)) && r.estado === 'ok')
      sesion.dir = palabras[1].startsWith('/') ? palabras[1] : `${sesion.dir}/${palabras[1]}`;
    if (orden === 'boxselect' && r.estado === 'ok' && palabras.length > 1) {
      // sin ventanas, la selección sobrevive a close y a otro load, y solo se puede quitar con una
      // imagen cargada: al soltar el motor puede no haberla, así que se deja preparada una mínima
      if (!sesion.seleccion) await motor.escribir(MINIMA, fitsMascara(new Uint8Array(64), 8, 8, 8, 8));
      sesion.seleccion = true;
    }
    // cancelar justo cuando el comando acaba: Siril responde «ok», pero no hay que seguir
    if (r.estado !== 'ok' || corriendo.cancelando) throw new Fallo(l, corriendo.cancelando ? { ...r, estado: 'cancelado' } : r);
    return r;
  }

  /** Tras comandos «set…»: cómo volver a los ajustes de antes. */
  async function anotarAjustes(motor, lineas) {
    if (!sesion || !lineas.some((l) => cambiaAjustes(l.texto))) return;
    const ahora = leerAjustesSiril((await callado(motor, 'get -a')).registro ?? []);
    const usa = (x) => lineas.some((l) => partirLinea(l.texto)[0]?.toLowerCase() === x) || sesion.deshacer.some((d) => d.startsWith(x));
    sesion.deshacer = [...restaurarAjustes(sesion.antes, ahora),
      ...(usa('setfindstar') ? ['setfindstar reset'] : []),   // estos dos no salen en «get -a»
      ...(usa('setcpu') && sesion.hilos ? [`setcpu ${sesion.hilos}`] : [])];
  }

  /** nombre → marca de tiempo y tamaño de los archivos de la carpeta de trabajo. */
  async function fotoCarpeta(dir) {
    const c = enAlmacen(dir), r = new Map();
    if (c === null) return r;
    for (const x of await almacen.listar(c).catch(() => [])) {
      if (x.tipo !== 'archivo') continue;
      const f = await almacen.archivo(`${c}/${x.nombre}`).catch(() => null);
      if (f) r.set(x.nombre, { marca: `${f.lastModified}-${f.size}`, tamaño: f.size });
    }
    return r;
  }

  async function mirarArchivos() {
    const dir = sesion?.dir ?? carpeta(), c = enAlmacen(dir);
    const lista = c !== null ? await almacen.listar(c).catch(() => []) : [];
    const visibles = lista.filter((x) => !x.nombre.startsWith('.'));
    archivos = visibles.map((x) => x.nombre);
    return visibles;
  }

  async function correr(lineas, esScript) {
    const motor = motorActual();
    if (corriendo || !motor || !ocupar(dueño)) { pintar(); return; }
    corriendo = { esScript, actual: 0, hechas: 0, total: lineas.filter((l) => !l.comentario).length, fraccion: 0, texto: '', cancelando: false };
    if (esScript) limpiarResultado();   // un comando suelto no borra lo que dejó el script
    pintar();
    const t0 = performance.now();
    const c = carpeta();
    let antes = null, fallo = null, vista = false;
    try {
      const nueva = sesion?.carpeta !== c;
      await abrirSesion(motor);
      await espacioLibre(motor);   // lo que queda en el disco del navegador, para Siril (E14)
      antes = await fotoCarpeta(c);
      const vuelta = sesion.dir;
      if (esScript && !nueva && vuelta !== c) { await callado(motor, `cd ${c}`); sesion.dir = c; }
      for (const l of lineas) {
        if (l.comentario) { escribir(l.texto, 'comentario'); continue; }
        if (corriendo.cancelando) throw new Fallo(l, { estado: 'cancelado' });
        Object.assign(corriendo, { actual: l.n, fraccion: 0, texto: l.texto });
        if (esScript) marcas.set(l.n, 'activa');
        pintarProgreso();
        pintarNumeros();
        escribir(`siril> ${l.texto}`, 'orden');
        if (esScript && esFin(l.texto)) { marcas.set(l.n, 'hecha'); break; }
        await mandar(motor, l);
        corriendo.hechas++;
        if (esScript) marcas.set(l.n, 'hecha');
      }
    } catch (e) {
      fallo = e;
      if (esScript && e.linea?.n) marcas.set(e.linea.n, 'fallo');
    }
    try {
      await anotarAjustes(motor, lineas);
      if (esScript && sesion && sesion.dir !== c) { await callado(motor, `cd ${c}`); sesion.dir = c; }
      const ahora = antes ? await fotoCarpeta(c) : new Map();
      const nuevos = [...ahora].filter(([n, x]) => antes.get(n)?.marca !== x.marca);
      const resultado = id && nuevos.some(([n]) => n === 'resultado.fit');
      if (resultado && esScript && !fallo) { await hacerVista(motor); vista = true; }
      if (esScript || nuevos.length) await pintarArchivos(c, nuevos, resultado && !vista, vista);
      await mirarArchivos();
    } catch (e) {
      fallo ??= e;
    }
    const cancelado = fallo?.cancelado || (fallo && corriendo.cancelando);
    corriendo = null;
    soltar(dueño);
    const tiempo = duracion(performance.now() - t0);
    if (cancelado) {
      if (esScript) decir('consola-estado', fallo.linea?.n ? t('Cancelado en la línea {n}.', { n: fallo.linea.n }) : t('Cancelado.'));
      else escribir(t('Cancelado.'), 'salmon');
    } else if (fallo && esScript) {
      const reg = fallo.registro ?? [];
      const rojas = reg.filter((x) => x.color === 'red').map((x) => x.texto.replace(/^Error in line 1 /, `Error in line ${fallo.linea?.n} `));
      const detalle = (rojas.length ? rojas : reg.map((x) => x.texto)).slice(-6).join('\n');
      $('consola-error').hidden = false;
      pintarFallo('consola', { titulo: fallo.linea?.n ? t('El script paró en la línea {n}: {linea}', { n: fallo.linea.n, linea: fallo.linea.texto }) : t('El script no pudo empezar: {error}', { error: fallo.message }),
        detalle }, { almacenamiento: motor.almacenamiento });
      if (fallo.linea?.n) irALinea(fallo.linea.n);
    } else if (fallo && !fallo.linea) {
      escribir(fallo.message, 'red');
    } else if (esScript) {
      decir('consola-estado', t('Script terminado en {tiempo}.', { tiempo }));
    }
    pintar();
    if (parametroVista() !== id && vistaActual() === 'consola') abrir();   // se cambió de proyecto mientras tanto
  }

  /** vista.jpg del resultado, como el último paso de Procesar: con ella lo ven el visor y Editar. */
  async function hacerVista(motor) {
    corriendo.texto = t('Preparando la vista previa');
    pintarProgreso();
    await enSilencio(async () => {
      let r = await motor.ejecutar('load resultado');
      const m = (r.registro ?? []).map((e) => /(\d+)x(\d+) pixels/.exec(e.texto)).find(Boolean);
      const reducir = m && Math.max(Number(m[1]), Number(m[2])) > MAX_VISTA ? [`resample -maxdim=${MAX_VISTA}`] : [];
      for (const l of ['autostretch', ...reducir, 'savejpg vista 90', 'close']) if (r.estado === 'ok') r = await motor.ejecutar(l);
      if (r.estado !== 'ok') throw new Error(t('No se pudo preparar la vista previa del resultado.'));
    });
  }

  async function preparar() {
    const motor = motorActual();
    if (corriendo || !motor || !ocupar(dueño)) return;
    corriendo = { esScript: false, actual: 0, hechas: 0, total: 1, fraccion: 0, texto: '', cancelando: false };
    pintar();
    try {
      await abrirSesion(motor);
      const vuelta = sesion.dir;
      if (vuelta !== sesion.carpeta) await callado(motor, `cd ${sesion.carpeta}`);
      sesion.dir = sesion.carpeta;
      await hacerVista(motor);
      escribir(t('Vista previa lista. Se cerró la imagen que estaba cargada.'), 'salmon');
      $('consola-preparar').hidden = true;
      mostrarVer();
    } catch (e) {
      escribir(e.message, 'red');
    } finally {
      corriendo = null;
      soltar(dueño);
      pintar();
    }
  }

  function mostrarVer() { Object.assign($('consola-ver'), { hidden: false, href: `#/visor/${encodeURIComponent(id)}` }); }

  async function pintarArchivos(dir, nuevos, ofrecer, vista) {
    const visibles = nuevos.filter(([n]) => !n.startsWith('.') && n !== 'proyecto.json');
    $('consola-archivos').hidden = !visibles.length;
    $('consola-preparar').hidden = !ofrecer;
    $('consola-ver').hidden = true;
    if (vista) mostrarVer();
    $('consola-lista-archivos').replaceChildren(...visibles.map(([nombre, x]) => {
      const li = document.createElement('li');
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'enlace', textContent: nombre, title: t('Descargar') });
      b.translate = false;
      b.addEventListener('click', async () => {
        try {
          bajar(await almacen.archivo(`${enAlmacen(dir)}/${nombre}`), nombre);
        } catch (e) { escribir(e.message, 'red'); }
      });
      li.append(b, ` · ${tamañoLegible(x.tamaño)}`);
      return li;
    }));
    const img = $('consola-imagen');
    const foto = visibles.find(([n]) => IMAGEN.test(n))?.[0] ?? (vista ? 'vista.jpg' : null);
    if (urlImagen) URL.revokeObjectURL(urlImagen);
    urlImagen = null;
    img.hidden = !foto;
    if (!foto) { img.removeAttribute('src'); return; }
    const f = await almacen.archivo(`${enAlmacen(dir)}/${foto}`).catch(() => null);
    if (!f) { img.hidden = true; return; }
    img.src = urlImagen = URL.createObjectURL(f.slice(0, f.size, /png$/i.test(foto) ? 'image/png' : 'image/jpeg'));
    await img.decode().catch(() => { img.hidden = true; });
  }

  function bajar(blob, nombre) {
    const i = nombre.lastIndexOf('.');
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: nombreDescarga(i > 0 ? nombre.slice(0, i) : nombre, i > 0 ? nombre.slice(i + 1) : 'txt') });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ── consola: un comando ───────────────────────────────────────────────────
  async function enviar() {
    const campo = $('consola-linea');
    const linea = campo.value.trim();
    if (!linea || corriendo || $('consola-enviar').disabled) return;
    campo.value = '';
    historial.añadir(linea);
    recordar('historial', historial.lineas);
    const orden = partirLinea(linea)[0]?.toLowerCase();
    $('consola-log').scrollTop = $('consola-log').scrollHeight;
    if (orden === 'clear') { $('consola-log').replaceChildren(); sugerir(); $('consola-form').dataset.hechos = String(++nHechos); return; }
    if (orden === 'ls' || orden === 'dir') {   // en Siril solo existe con ventanas
      escribir(`siril> ${linea}`, 'orden');
      const lista = await mirarArchivos();
      escribir(lista.length ? lista.map((x) => (x.tipo === 'carpeta' ? `${x.nombre}/` : `${x.nombre}  ${tamañoLegible(x.tamaño)}`)).join('\n') : t('La carpeta está vacía.'));
    } else if (esFin(linea)) {
      escribir(`siril> ${linea}`, 'orden');
      escribir(t('«exit» acaba un script; aquí no hace falta.'), 'salmon');
    } else {
      const p = problema(linea, comandos);
      if (p) {
        escribir(`siril> ${linea}`, 'orden');
        escribir(p, 'red');
      } else {
        await correr([{ n: 1, texto: linea, comentario: linea.startsWith('#') }], false);
      }
    }
    sugerir();
    $('consola-form').dataset.hechos = String(++nHechos);
  }

  function sugerir() {
    const campo = $('consola-linea');
    const r = completar(campo.value, campo.selectionStart ?? campo.value.length, comandos, archivos);
    opciones = r.opciones.map((o) => ({ desde: r.desde, texto: o }));
    $('consola-sugerencias').replaceChildren(...opciones.slice(0, MAX_SUGERENCIAS).map((o) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: o.texto, title: resumen(o.texto)?.texto ?? '' });
      b.addEventListener('click', () => { poner(o.desde, o.texto, true); campo.focus(); });
      return b;
    }));
    pintarAyuda($('consola-ayuda-linea'), campo.value);
  }

  function poner(desde, x, entero) {
    const campo = $('consola-linea');
    const resto = campo.value.slice(campo.selectionStart);
    const fin = entero && !x.endsWith('=') && !resto.startsWith(' ') ? `${x} ` : x;
    campo.value = campo.value.slice(0, desde) + fin + resto;
    campo.setSelectionRange(desde + fin.length, desde + fin.length);
    sugerir();
  }

  function tecla(e) {
    const campo = $('consola-linea');
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && opciones.length) {
      e.preventDefault();   // sin sugerencias, el tabulador sigue de largo como siempre
      if (opciones.length === 1) { poner(opciones[0].desde, opciones[0].texto, true); return; }
      const comun = prefijoComun(opciones.map((o) => o.texto));
      const escrito = campo.value.slice(opciones[0].desde, campo.selectionStart);
      if (comun.length > escrito.length) poner(opciones[0].desde, comun, false);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const l = historial.mover(e.key === 'ArrowUp' ? -1 : 1, campo.value);
      e.preventDefault();
      if (l === null) return;
      campo.value = l;
      campo.setSelectionRange(l.length, l.length);
      sugerir();
    }
  }

  // ── script ────────────────────────────────────────────────────────────────
  function irALinea(n) {
    const area = $('consola-texto');
    const alto = parseFloat(getComputedStyle(area).lineHeight) || 20;
    area.scrollTop = Math.max(0, (n - 1) * alto - area.clientHeight / 2);
    $('consola-numeros').scrollTop = area.scrollTop;
  }

  async function ejecutarScript() {
    if (corriendo || $('consola-ejecutar').disabled) return;
    const problemas = revisarScript(texto(), comandos);
    if (problemas.length) {
      limpiarResultado();
      for (const p of problemas) marcas.set(p.n, 'fallo');
      decir('consola-estado', tn(problemas.length, 'No se ejecutó: hay una línea que Siril no aceptaría.', 'No se ejecutó: hay {n} líneas que Siril no aceptaría.'));
      $('consola-problemas').hidden = false;
      $('consola-problemas').replaceChildren(...problemas.slice(0, 20).map((p) => Object.assign(document.createElement('li'), { textContent: t('Línea {n}: {que}', { n: p.n, que: p.texto }) })));
      irALinea(problemas[0].n);
      pintarNumeros();
      return;
    }
    await correr(leerScript(texto()), true);
  }

  function lineaDelCursor() {
    const area = $('consola-texto');
    const i = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
    return area.value.slice(i).split('\n')[0];
  }

  function cambioTexto() {
    if (marcas.size) limpiarResultado();
    recordar('borrador', { texto: texto(), abierto });
    pintarAyuda($('consola-ayuda'), lineaDelCursor());
    pintar();
  }

  /** Pone otro texto en el editor; el que había se puede recuperar. */
  function ponerTexto(nuevo, nombre) {
    anterior = texto().trim() && texto() !== nuevo ? { texto: texto(), abierto } : null;
    abierto = nombre;
    $('consola-texto').value = nuevo;
    $('consola-nombre').value = nombre?.replace(/\.ssf$/, '') ?? '';
    $('consola-texto').scrollTop = 0;
    limpiarResultado();
    decir('consola-guardado', null);
    cambioTexto();
  }

  async function pintarAbrir() {
    const n = ++listando;
    const lista = (await almacen.listar('scripts').catch(() => [])).filter((x) => x.tipo === 'archivo' && /\.ssf$/.test(x.nombre));
    const luces = id ? (await repo.obtener(id).catch(() => null))?.recuento.lights ?? 0 : 0;
    if (n !== listando) return;
    const op = (valor, etiqueta, traducible = true) => {
      const o = new Option(etiqueta, valor);
      if (!traducible) o.translate = false;
      return o;
    };
    const guardados = document.createElement('optgroup');
    guardados.label = t('Guardados');
    guardados.append(...lista.map((x) => op(`g:${x.nombre}`, x.nombre, false)));
    $('consola-abrir').replaceChildren(op('', t('Elegir…')), op('nuevo', t('En blanco')),
      ...(luces >= 2 ? [op('proyecto', t('El de «Procesar» para este proyecto'))] : []), ...(lista.length ? [guardados] : []));
    $('consola-abrir').value = '';
  }

  async function abrirScript(valor) {
    try {
      if (valor === 'nuevo') ponerTexto('', null);
      else if (valor === 'proyecto') {
        const ficha = await repo.obtener(id);
        const { camara } = await deducirCamara(repo, id, await repo.tomas(id, 'lights'));
        ponerTexto(generarScript({ tomas: ficha.recuento, camara }).texto, null);
      } else if (valor.startsWith('g:')) ponerTexto(await almacen.leerTexto(`scripts/${valor.slice(2)}`), valor.slice(2));
    } catch (e) {
      decir('consola-guardado', t('No se pudo abrir: {error}', { error: e.message }));
    }
    $('consola-abrir').value = '';
  }

  async function guardar() {
    const nombre = nombreScript($('consola-nombre').value);
    if (!nombre) { decir('consola-guardado', t('Escribe un nombre para guardarlo.')); $('consola-nombre').focus(); return; }
    try {
      if (nombre !== abierto && nombre !== reemplazar && await almacen.existe(`scripts/${nombre}`)) {
        reemplazar = nombre;
        decir('consola-guardado', t('Ya hay un script «{nombre}». Pulsa Guardar otra vez para reemplazarlo.', { nombre }));
        return;
      }
      await almacen.escribir(`scripts/${nombre}`, texto());
      reemplazar = null;
      abierto = nombre;
      $('consola-nombre').value = nombre.replace(/\.ssf$/, '');
      recordar('borrador', { texto: texto(), abierto });
      decir('consola-guardado', t('Guardado como «{nombre}».', { nombre }));
      await pintarAbrir();
    } catch (e) {
      decir('consola-guardado', t('No se pudo guardar: {error}', { error: e.message }));
    }
    pintar();
  }

  async function borrar() {
    const nombre = abierto;
    try {
      await almacen.borrar(`scripts/${nombre}`);
      abierto = null;
      recordar('borrador', { texto: texto(), abierto });
      decir('consola-guardado', t('Borrado «{nombre}». El texto sigue aquí por si quieres guardarlo otra vez.', { nombre }));
      await pintarAbrir();
    } catch (e) {
      decir('consola-guardado', t('No se pudo borrar: {error}', { error: e.message }));
    }
    pintar();
  }

  // ── abrir la vista ────────────────────────────────────────────────────────
  async function abrir() {
    const cuerpo = document.querySelector('[data-vista="consola"]');
    if (corriendo) { pintar(); return; }   // sigue con su carpeta; al acabar se mira otra vez
    delete cuerpo.dataset.listo;
    const pedido = parametroVista();
    if (!comandos.length) comandos = (await import('./comandos-siril.js')).COMANDOS;
    const lista = await repo.listar().catch(() => []);
    if (parametroVista() !== pedido || vistaActual() !== 'consola' || corriendo) return;
    const buenos = lista.filter((p) => !p.dañado);
    const p = buenos.find((x) => x.id === pedido);
    if (id !== (p?.id ?? '')) { limpiarResultado(); if (sesion && !ocupadoPor()) cerrarSesion(false); }
    id = p?.id ?? '';
    nombreProyecto = p?.nombre ?? '';
    const sel = $('consola-carpeta');
    sel.replaceChildren(...buenos.map((x) => { const o = new Option(x.nombre, x.id); o.translate = false; return o; }), new Option(t('La de la página Apilar (se borra al cerrar)'), ''));
    sel.value = id;
    $('consola-volver').href = id ? `#/proyecto/${encodeURIComponent(id)}` : '#/proyectos';
    $('consola-volver').textContent = id ? t('‹ Proyecto') : t('‹ Proyectos');
    if (pedido && !p) escribir(t('Ese proyecto ya no existe.'), 'red');
    if (id) document.title = `${APP} · ${nombreProyecto}`;
    await Promise.all([pintarAbrir(), mirarArchivos()]);
    pintarAyuda($('consola-ayuda'), lineaDelCursor());
    sugerir();
    pintar();
    cuerpo.dataset.listo = 'si';
  }

  const b = guardado('borrador');
  if (typeof b?.texto === 'string') {
    $('consola-texto').value = b.texto;
    abierto = typeof b.abierto === 'string' ? b.abierto : null;
    $('consola-nombre').value = abierto?.replace(/\.ssf$/, '') ?? '';
  }
  // lo que se escribe y lo que contesta Siril no es para el traductor del navegador (en el HTML, translate="no" dejaría sin traducir su aria-label)
  for (const x of ['consola-texto', 'consola-log', 'consola-sugerencias', 'consola-linea']) $(x).translate = false;
  $('consola-log').setAttribute('aria-label', t('Lo que contesta Siril'));
  $('consola-texto').placeholder = ['# ' + t('Un script: un comando por línea'), 'load resultado', 'autostretch', 'savejpg prueba 90'].join('\n');
  $('consola-carpeta').addEventListener('change', (e) => ir('consola', e.target.value));
  $('consola-abrir').addEventListener('change', (e) => abrirScript(e.target.value));
  $('consola-texto').addEventListener('input', cambioTexto);
  $('consola-texto').addEventListener('scroll', () => { $('consola-numeros').scrollTop = $('consola-texto').scrollTop; });
  for (const ev of ['keyup', 'click']) $('consola-texto').addEventListener(ev, () => pintarAyuda($('consola-ayuda'), lineaDelCursor()));
  $('consola-texto').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ejecutarScript(); }
  });
  $('consola-ejecutar').addEventListener('click', ejecutarScript);
  $('consola-cancelar').addEventListener('click', () => {
    if (!corriendo) return;
    corriendo.cancelando = true;
    motorActual().cancelar();
    pintar();
  });
  $('consola-form').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
  $('consola-linea').addEventListener('input', sugerir);
  $('consola-linea').addEventListener('keydown', tecla);
  $('consola-preparar').addEventListener('click', preparar);
  $('consola-guardar').addEventListener('click', guardar);
  $('consola-borrar').addEventListener('click', borrar);
  $('consola-nombre').addEventListener('input', () => { reemplazar = null; });
  $('consola-descargar').addEventListener('click', () => bajar(new Blob([texto()], { type: 'text/plain' }), nombreScript($('consola-nombre').value) ?? 'script.ssf'));
  $('consola-importar').addEventListener('click', () => $('consola-archivo').click());
  $('consola-archivo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    ponerTexto((await f.text()).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), null);
    $('consola-nombre').value = nombreScript(f.name.replace(/\.txt$/i, ''))?.replace(/\.ssf$/, '') ?? '';
  });
  $('consola-recuperar').addEventListener('click', () => { const a = anterior; anterior = null; ponerTexto(a.texto, a.abierto); });
  alCambiar((d) => {
    if (d && d !== dueño) cerrarSesion();
    if (vistaActual() === 'consola') pintar();
  });
  alAbrir('consola', abrir);
  if (vistaActual() === 'consola') abrir();
}
