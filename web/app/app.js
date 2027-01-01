// app.js — interfaz común: apilado (W10: elegir fotos, apilar, ver y descargar), vistas y
// tema (E1).
// SPDX-License-Identifier: GPL-3.0-or-later
import { t, tn, traducirDom } from './idioma.js';
import { obtenerMotor } from './motor.js';
import { iniciarVistas, alAbrir } from './vistas.js';
import { iniciarTema } from './tema.js';
import { asegurarAislamiento } from './aislamiento.js';
import { tomasDeEjemplo } from './ejemplo.js';
import { EXTENSIONES, nombreSeguro } from './proyectos.js';
import { AlmacenOpfs, AlmacenMemoria } from './almacen.js';
import { iniciarProyectos } from './vista-proyectos.js';
import { iniciarProyecto } from './vista-proyecto.js';
import { iniciarCopia } from './vista-copia.js';
import { generarScript } from './script-siril.js';
import { iniciarProcesar } from './vista-procesar.js';
import { iniciarVisor } from './vista-visor.js';
import { iniciarEditar } from './vista-editar.js';
import { iniciarExportar } from './vista-exportar.js';
import { iniciarAjustes } from './vista-ajustes.js';
import { iniciarVelocidad } from './vista-velocidad.js';
import { iniciarCatalogos } from './vista-catalogos.js';
import { iniciarAstrometria } from './vista-astrometria.js';
import { iniciarConsola } from './vista-consola.js';
import { iniciarAcerca } from './vista-acerca.js';
import { leerAjustes, alCambiarAjustes, limiteEfectivo, describirLimite, espacioLibre } from './ajustes.js';
import { ponerMotor, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { ayudaFallo } from './errores.js';
import { anotarFallo, escucharFallos, reunirInforme, textoInforme } from './informe.js';

const $ = (id) => document.getElementById(id);
const RAW = /\.(dng|cr[23]|nef|arw|orf|rw2|raf|pef)$/i;
const MAX_VISTA = 2048;  // lado mayor de la vista previa, en píxeles

let motor = null;
let fotos = [];          // nombres ya escritos en lights/
let subiendo = false;
let ocupado = false;
let cancelando = false;   // el usuario pulsó Cancelar

// ── Estado general ──────────────────────────────────────────────────────────

let caido = false;   // el wasm abortó: ya no vuelve (E15)
function estadoMotor(estado, texto) {
  const chip = $('estado-motor');
  chip.dataset.estado = estado;
  chip.textContent = texto;
}

// el motor es uno para toda la interfaz (motor-compartido.js): este es el trabajo de esta página
const TRABAJO_APILAR = {
  nombre: t('apilando en la página Apilar'),
  registro: (e) => registrar(e),
  progreso: (e) => progreso(e.fraccion, e.texto),
};

function actualizarBotones() {
  const otro = ocupadoPor() && ocupadoPor() !== TRABAJO_APILAR ? ocupadoPor() : null;
  $('apilar').disabled = !motor || ocupado || subiendo || fotos.length < 2 || Boolean(otro);
  $('fotos').disabled = !motor || ocupado || subiendo || Boolean(otro);
  $('ejemplo').disabled = !motor || ocupado || subiendo || Boolean(otro);
  $('cancelar').hidden = !ocupado;
  $('apilar-ocupado').hidden = !otro;
  $('apilar-ocupado').textContent = otro ? t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre }) : '';
  estadoMotor(...(caido ? ['error', t('Motor detenido')] : !motor ? [$('estado-motor').dataset.estado, $('estado-motor').textContent]
    : ocupado || subiendo || otro ? ['ocupado', t(subiendo ? 'Cargando fotos…' : otro ? 'Procesando…' : 'Trabajando…')] : ['listo', t('Motor listo')]));
}

function aviso(texto) {
  $('aviso').hidden = !texto;
  $('aviso').textContent = texto ?? '';
}

// ── Registro y progreso ─────────────────────────────────────────────────────

const MAX_LINEAS = 3000;
function registrar(e) {
  const pre = $('registro');
  const linea = document.createElement('span');
  if (e.color) linea.className = e.color;
  linea.textContent = e.texto + '\n';
  pre.append(linea);
  while (pre.childNodes.length > MAX_LINEAS) pre.firstChild.remove();
  pre.scrollTop = pre.scrollHeight;
}

let textoProgreso = '';
function progreso(fraccion, texto) {
  $('progreso').hidden = false;
  if (texto) textoProgreso = texto.trim();
  const barra = $('barra').parentElement;
  barra.classList.toggle('indeterminada', fraccion < 0);
  if (fraccion >= 0) $('barra').style.width = `${Math.round(fraccion * 100)}%`;
  $('texto-progreso').textContent =
    `${textoProgreso}${fraccion >= 0 ? ` · ${Math.round(fraccion * 100)} %` : ''}`;
}

function etapa(nombre, estado) {
  const li = document.querySelector(`#etapas [data-etapa="${nombre}"]`);
  if (li) li.dataset.estado = estado;
}

// ── 1. Fotos ────────────────────────────────────────────────────────────────

async function elegir(archivos) {
  const validos = [...archivos].filter((f) => EXTENSIONES.test(f.name))
                               .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!validos.length) { aviso(t('Ninguno de esos archivos es una foto que Siril pueda leer.')); return; }
  aviso(null);
  $('resultado').hidden = true;
  subiendo = true;
  fotos = [];
  actualizarBotones();
  try {
    await motor.borrar('lights').catch(() => {});
    const usados = new Set();
    let bytes = 0;
    for (const [i, f] of validos.entries()) {
      progreso(i / validos.length, t('Cargando fotos {i}/{n}', { i: i + 1, n: validos.length }));
      const nombre = nombreSeguro(f.name, usados);
      await motor.escribir(`lights/${nombre}`, f);
      fotos.push(nombre);
      bytes += f.size;
    }
    progreso(1, tn(validos.length, '{n} foto cargada', '{n} fotos cargadas'));
    $('debayer').checked = validos.some((f) => RAW.test(f.name));
    $('resumen-fotos').hidden = false;
    $('resumen-fotos').textContent = `${tn(fotos.length, '{n} foto', '{n} fotos')} · ${(bytes / 1e6).toFixed(1)} MB` +
      (fotos.length < 2 ? t(' — hacen falta al menos 2 para apilar') : '');
    $('lista-fotos').hidden = false;
    $('lista-fotos').querySelector('ol').replaceChildren(...validos.map((f) => {
      const li = document.createElement('li');
      li.textContent = f.name;
      return li;
    }));
  } catch (e) {
    fotos = [];
    aviso(t('No se pudieron cargar las fotos: {error}', { error: e.message }));
  } finally {
    subiendo = false;
    actualizarBotones();
  }
}

// ── 2. Apilar ───────────────────────────────────────────────────────────────

async function ejecutar(nombreEtapa, linea) {
  const r = await motor.ejecutar(linea);
  // cancelar justo cuando el comando acaba: Siril responde «ok», pero no hay que seguir
  if (r.estado !== 'ok' || cancelando) {
    etapa(nombreEtapa, 'fallo');
    const err = new Error(r.estado === 'cancelado' || cancelando
      ? 'cancelado' : t('Siril no pudo ejecutar «{comando}»', { comando: linea }));
    err.registro = r.registro;
    throw err;
  }
  return r;
}

async function apilar() {
  if (!ocupar(TRABAJO_APILAR)) { actualizarBotones(); return; }
  ocupado = true;
  cancelando = false;
  aviso(null);
  $('resultado').hidden = true;
  $('etapas').hidden = false;
  for (const li of document.querySelectorAll('#etapas li')) delete li.dataset.estado;
  actualizarBotones();
  const t0 = performance.now();
  const c = motor.carpeta;
  try {
    for (const r of ['process', 'result.fit', 'resultado-estirado.png', 'vista.jpg'])
      await motor.borrar(r).catch(() => {});
    await espacioLibre(motor);

    // el script lo arma el generador (E6): solo luces, sin voltear y con el nombre de siempre
    const script = generarScript({ tomas: { lights: fotos.length }, camara: $('debayer').checked ? 'color' : 'mono',
      carpeta: c, salida: 'result', voltear: false });
    const ETAPA = { ajustes: 'convertir', luces: 'convertir', alinear: 'alinear', apilar: 'apilar', resultado: 'apilar' };
    let reg = null;
    for (const p of script.pasos) {
      etapa(ETAPA[p.id], 'activa');
      for (const linea of p.comandos) {
        const r = await ejecutar(ETAPA[p.id], linea);
        if (linea.startsWith('register ')) reg = r;
      }
      etapa(ETAPA[p.id], 'hecha');
    }
    const m = reg?.registro.map((e) => /Total: (\d+) failed, (\d+) registered/.exec(e.texto)).find(Boolean);
    const alineadas = m ? Number(m[2]) : null;

    etapa('vista', 'activa');
    await ejecutar('vista', 'close');
    await ejecutar('vista', `cd ${c}`);
    // las tomas convertidas y alineadas ya no hacen falta: fuera, que ocupan varias veces las fotos
    await motor.borrar('process').catch(() => {});
    const carga = await ejecutar('vista', 'load result');
    const dim = carga.registro.map((e) => /(\d+)x(\d+) pixels/.exec(e.texto)).find(Boolean);
    const [ancho, alto] = dim ? [Number(dim[1]), Number(dim[2])] : [0, 0];
    await ejecutar('vista', 'autostretch');
    await ejecutar('vista', 'savepng resultado-estirado');
    if (Math.max(ancho, alto) > MAX_VISTA) await ejecutar('vista', `resample -maxdim=${MAX_VISTA}`);
    await ejecutar('vista', 'savejpg vista 90');
    const jpg = await motor.leer('vista.jpg');
    const img = $('vista');
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(new Blob([jpg], { type: 'image/jpeg' }));
    await img.decode();
    etapa('vista', 'hecha');

    const s = ((performance.now() - t0) / 1000).toFixed(1);
    $('datos-resultado').textContent = [
      ancho ? `${ancho}×${alto} px` : null,
      alineadas !== null ? t('{a} de {n} fotos alineadas', { a: alineadas, n: fotos.length }) : tn(fotos.length, '{n} foto', '{n} fotos'),
      `${s} s`,
    ].filter(Boolean).join(' · ');
    $('resultado').hidden = false;
    progreso(1, t('Apilado terminado'));
    $('resultado').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    if (e.message === 'cancelado') {
      // cancelar no es un fallo: la etapa interrumpida vuelve a quedar pendiente
      for (const li of document.querySelectorAll('#etapas li[data-estado="fallo"]')) delete li.dataset.estado;
      aviso(t('Apilado cancelado.'));
    } else {
      const detalle = (e.registro ?? []).slice(-6).map((r) => r.texto).join('\n');
      // qué pasó y qué hacer (E15): sin espacio, sin memoria, sin estrellas…
      const ayuda = ayudaFallo({ mensaje: e.message, registro: e.registro, almacenamiento: motor.almacenamiento });
      aviso(`${e.message}.${ayuda ? '\n' + ayuda : ''}${detalle ? '\n\n' + detalle : ''}`);
      anotarFallo('apilar', e.message, [ayuda, detalle].filter(Boolean).join('\n'));
    }
    $('progreso').hidden = true;  // el aviso ya dice qué pasó
  } finally {
    ocupado = false;
    soltar(TRABAJO_APILAR);
    actualizarBotones();
  }
}

// ── 3. Descargas ────────────────────────────────────────────────────────────

async function bajar(ruta, nombre, tipo) {
  const datos = await motor.leer(ruta);
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ── Ajustes: datos del motor ────────────────────────────────────────────────

const MB = (b) => `${Math.round(b / 2 ** 20)} MB`;
async function datosMotor() {
  const dato = (n, t) => { document.querySelector(`#datos-motor [data-dato="${n}"]`).textContent = t; };
  if (!motor) return;
  dato('version', motor.version.replace(/^unreleased /, ''));
  dato('tipo', t(motor.tipo ?? (globalThis.SirilNativo ? 'nativo (app)' : 'WebAssembly en el navegador')));
  dato('almacenamiento', t(motor.almacenamiento === 'opfs'
    ? 'disco del navegador (OPFS)' : 'memoria (se pierden al cerrar)'));
  try {
    const m = await motor.memoria();
    // tras un procesado con menos hilos (E13), los que usa ahora de los que tiene
    const max = motor.hilosMaximos;
    dato('hilos', max && m.hilos !== max ? t('{a} de {n}', { a: m.hilos, n: max }) : String(m.hilos));
    dato('memoria', m.reservada !== undefined
      ? t('{reservada} reservados de {maxima} · Siril cree disponibles {disponible}', { reservada: MB(m.reservada), maxima: MB(m.maxima), disponible: MB(m.disponible) })
      : t('Siril cree disponibles {disponible}', { disponible: MB(m.disponible) }));
    // el que tiene puesto el motor (E14), y de dónde sale
    const l = limiteEfectivo(leerAjustes());
    dato('limite', !m.limite ? t('sin límite') : m.limite === l.mb * 2 ** 20 ? describirLimite(l) : MB(m.limite));
  } catch { /* motor ocupado o sin el dato: se queda el guion */ }
}

/** Pone al motor el límite de memoria de los ajustes (E14). Un motor sin límite (anterior a
 *  E14, o el nativo de la app) sigue como estaba. */
async function limitarMemoria(a) {
  if (!motor?.limitarMemoria) return;
  try {
    await motor.limitarMemoria(limiteEfectivo(a).mb);
  } catch (e) {
    console.warn(`sin límite de memoria: ${e.message}`);
  }
}

// ── Arranque ────────────────────────────────────────────────────────────────

function enlazar() {
  // Ajustes → Motor (E16): los datos para contar un fallo, al portapapeles
  $('copiar-informe').addEventListener('click', async () => {
    const texto = textoInforme(await reunirInforme({ motor }));
    const estado = $('informe-estado');
    try {
      await navigator.clipboard.writeText(texto);
      Object.assign(estado, { hidden: false, textContent: t('Copiados: pégalos en tu mensaje.') });
      $('informe-texto').hidden = true;
    } catch {
      // sin permiso para el portapapeles: a la vista, para seleccionarlos a mano
      Object.assign(estado, { hidden: false, textContent: t('No se pudieron copiar solos: selecciónalos aquí abajo.') });
      Object.assign($('informe-texto'), { hidden: false, textContent: texto });
    }
  });
  $('fotos').addEventListener('change', (e) => { elegir(e.target.files); e.target.value = ''; });
  const zona = $('zona-fotos');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
  zona.addEventListener('drop', (e) => {
    e.preventDefault();
    zona.classList.remove('encima');
    if (motor && !ocupado && !subiendo) elegir(e.dataTransfer.files);
  });
  $('ejemplo').addEventListener('click', ejemplo);
  $('apilar').addEventListener('click', apilar);
  $('cancelar').addEventListener('click', () => { cancelando = true; motor.cancelar(); });
  $('bajar-fits').addEventListener('click', () => bajar('result.fit', t('apilado.fit'), 'image/fits'));
  $('bajar-png').addEventListener('click', () => bajar('resultado-estirado.png', t('apilado-estirado.png'), 'image/png'));
}

async function ejemplo() {
  subiendo = true;
  actualizarBotones();
  aviso(null);
  let archivos;
  try {
    archivos = await tomasDeEjemplo(progreso);
  } catch (e) {
    aviso(t('No se pudieron generar las tomas de ejemplo: {error}', { error: e.message }));
    $('progreso').hidden = true;
    return;
  } finally {
    subiendo = false;
    actualizarBotones();
  }
  await elegir(archivos);
}

async function arrancar() {
  // el HTML está escrito en español: en inglés se traduce antes de que nada pinte encima (E15)
  traducirDom();
  escucharFallos();
  iniciarTema();
  iniciarVistas();
  // alAbrir guarda una función por vista: la tarjeta de procesado (E13) y los datos del motor
  const abrirAjustes = iniciarAjustes();
  const abrirVelocidad = iniciarVelocidad();   // tarjeta «Velocidad» (H5b)
  let abrirCatalogos = null;   // tarjeta de catálogos (G1b): necesita el almacén
  alAbrir('ajustes', () => { abrirAjustes(); abrirVelocidad(); datosMotor(); abrirCatalogos?.(); });
  enlazar();
  actualizarBotones();
  // en GitHub Pages, el service worker pone el aislamiento que necesitan los hilos (W12);
  // si hace falta, recarga la página y no vuelve
  await asegurarAislamiento();
  // proyectos (E3): no necesitan el motor, se ven mientras carga. Sin OPFS, en memoria.
  const almacen = await AlmacenOpfs.abrir().catch(() => new AlmacenMemoria());
  const { alRestaurar } = iniciarProyectos(almacen);
  iniciarCopia(almacen, { alRestaurar });
  iniciarProyecto(almacen);
  iniciarProcesar(almacen);
  iniciarVisor(almacen);
  iniciarEditar(almacen);
  iniciarExportar(almacen);
  iniciarAstrometria(almacen);
  iniciarConsola(almacen);
  iniciarAcerca();
  abrirCatalogos = iniciarCatalogos(almacen);
  if (document.documentElement.dataset.vista === 'ajustes') abrirCatalogos();
  alCambiar(actualizarBotones);
  try {
    // OPFS por defecto (W11b): las fotos y los intermedios quedan en el disco del navegador y
    // no en la memoria de wasm, que en el móvil es lo que se acaba. Si el navegador no tiene
    // OPFS (p. ej. navegación privada), en memoria. ?almacenamiento=memoria|opfs lo fuerza.
    const pedido = new URLSearchParams(location.search).get('almacenamiento');
    try {
      motor = await obtenerMotor({ almacenamiento: pedido ?? 'opfs' });
    } catch (e) {
      if (pedido) throw e;
      console.warn(`OPFS no disponible (${e.message}): archivos en memoria`);
      motor = await obtenerMotor({ almacenamiento: 'memoria' });
    }
    // stderr del motor (errores de Emscripten, de OPFS…): a la consola, para depurar
    motor.alSalida = (e) => { if (e.error) console.warn(`[motor] ${e.texto}`); };
    // si el wasm se cae, no vuelve: lo dice el chip de arriba en todas las vistas (E15)
    motor.alCaido = (e) => {
      caido = true;
      anotarFallo('motor', 'Motor detenido', e.texto);
      $('estado-motor').title = t('{causa}. Recarga la página para volver a empezar.', { causa: e.texto });
      actualizarBotones();
    };
    // registro y progreso van al trabajo que ocupa el motor; sin trabajo, al registro de Apilar
    // hilos del motor antes de que nadie mande setcpu: el máximo de los ajustes (E13)
    motor.hilosMaximos = (await motor.memoria().catch(() => null))?.hilos ?? null;
    // límite de memoria (E14): con la RAM del dispositivo o el elegido en Ajustes
    await limitarMemoria(leerAjustes());
    alCambiarAjustes(async (a) => {
      await limitarMemoria(a);
      if (document.documentElement.dataset.vista === 'ajustes') datosMotor();
    });
    ponerMotor(motor, { registro: registrar });
    $('version').textContent = motor.version.replace(/^unreleased /, '');
    // versión publicada del sitio (la pone tools/montar-web.sh), para los informes de prueba
    const web = document.querySelector('meta[name="version-web"]')?.content;
    if (web) $('version').textContent += ` · web ${web}`;
    estadoMotor('listo', t('Motor listo'));
    if (document.documentElement.dataset.vista === 'ajustes') datosMotor();
  } catch (e) {
    estadoMotor('error', t('Motor no disponible'));
    anotarFallo('motor', `No arranca: ${e.message}`, `crossOriginIsolated: ${globalThis.crossOriginIsolated}`);
    aviso(t('No se pudo arrancar el motor de Siril: {error}', { error: e.message }) +
      (globalThis.crossOriginIsolated ? '' : t('\nEl navegador no permite hilos en esta página (falta aislamiento COOP/COEP).')));
  }
  actualizarBotones();
}

arrancar();
