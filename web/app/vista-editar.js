// vista-editar.js — edición del resultado: estirado (E10); fondo, color y curvas (E11).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// #/editar/<id>. El resultado del procesado (resultado.fit) es lineal y casi negro: aquí se
// le quita el gradiente del fondo, se estira con Siril (automático, asinh o GHT), se satura y
// se le aplican curvas, moviendo deslizadores. Los cuatro pasos (PASOS de edicion.js) se
// pintan igual: botones de método (si hay más de uno), deslizadores y opciones.
//   - Vista previa con retardo: al abrir se guarda una copia reducida del resultado
//     (edicion-base.fit, como mucho LADO_PREVIA px); cada cambio, cuando se deja de mover el
//     deslizador RETARDO ms (o al soltarlo), se aplica a esa copia y se ve como JPEG. Si llega
//     otro cambio mientras se calcula, se calcula solo el último.
//   - «Aplicar al resultado» aplica lo mismo al resultado entero y guarda editado.fit (32 bits)
//     y vista.jpg (la del visor). resultado.fit no se toca: se puede volver a editar.
//   - La edición se guarda en edicion.json del proyecto (versión 2: {metodos, valores} por paso,
//     también los valores de los otros métodos), y se recupera al volver. Lee la versión 1 de E10.
// Los comandos salen de edicion.js; Siril los ejecuta igual que siril-cli (tools/test-edicion-web.sh).
// Color fotométrico (G3b): antes de los cuatro pasos puede ir pcc, que necesita el resultado en
// color, resuelto (Astrometría deja el WCS en resultado.fit) y los catálogos de G1. Corre al
// preparar la copia reducida (sobre el resultado entero, antes de reducirlo: los factores son los
// mismos que al aplicar) y otra vez al aplicar; mover los deslizadores no lo repite.
// Nitidez (G4b): la deconvolución es un paso «de base» (PASOS.nitidez.base): tarda segundos,
// así que se hace al preparar la copia reducida (después de reducirla, con la FWHM de la PSF
// gaussiana a escala) y al aplicar, no en cada vista previa. Mientras trabaja se ve el progreso
// de Siril y se puede cancelar; si se sale de la pantalla, sigue en segundo plano.
// Ruido (G5b): la reducción de ruido (denoise, NL-Bayes) es otro paso de base, después de la
// nitidez y con su mismo progreso y «Cancelar». En la vista previa se mide además el ruido del
// fondo que queda (bgnoise), para enseñarlo.
// Puntos del fondo (H3): con «A mano», las muestras se ponen sobre la vista previa con el lápiz, el
// dedo o el ratón, con una lupa (puntos-fondo.js). Cada gesto terminado es un cambio más.
// Zona pintada (H3b): el último paso cambia el brillo, el contraste y la saturación solo en lo que se
// pinta sobre la vista previa (mascara.js). Se guardan los trazos; la máscara se escribe antes de los
// comandos que la usan, al tamaño de la imagen. El tinte verde se quita al mover un ajuste, para ver
// el resultado, y vuelve al acercar el lápiz. La herramienta y el pincel no se guardan.
// Deshacer (G6b): «Deshacer» y «Rehacer» (y Ctrl+Z, Ctrl+Mayús+Z o Ctrl+Y) vuelven a los ajustes
// anteriores (PilaAjustes de historial.js): cada cambio terminado es un paso. Para que deshacer un
// cambio lento (nitidez, ruido, PCC) no lo recalcule, las copias reducidas ya preparadas se
// guardan (las MAX_COPIAS últimas, edicion-base.fit, edicion-base-2.fit…) con su clave.
import { APP } from './nombre.js';
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { PASOS, pasoPorDefecto, comandosEdicion, comandosCalibracion, comandosNitidez, comandosLimpieza, puntosNecesarios, ajustarGht, resumirEdicion, puntosCurva, splineCurva, aValor, aPosicion } from './edicion.js';
import { estadoCatalogos, comandosCatalogos } from './catalogos.js';
import { cabeceraFits } from './clasificar.js';
import { leerPcc } from './color.js';
import { leerPsf, leerAplicada } from './deconvolucion.js';
import { leerRuido, leerBgnoise } from './ruido.js';
import { capaPuntos, puntosValidos, repartir, MAX_PUNTOS } from './puntos-fondo.js';
import { capaPincel, trazosValidos, hayPintado, parteCubierta, fitsMascara, ARCHIVO_MASCARA, MAX_TRAZOS, PINCEL } from './mascara.js';
import { PilaAjustes, cambiosEntre } from './historial.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { nombreDescarga } from './vista-procesar.js';
import { pintarFallo } from './errores.js';
import { t } from './idioma.js';

const LADO_PREVIA = 1024;   // lado mayor de la copia para la vista previa
const MAX_VISTA = 4096;     // lado mayor de vista.jpg (como el procesado, E8/E9)
const RETARDO = 250;        // ms sin mover el deslizador antes de calcular la vista previa
const SIN_TRAZOS = [];
const MAX_COPIAS = 4;       // copias reducidas ya preparadas que se guardan (G6b; unos 8 MB cada una a 1024 px)

export function iniciarEditar(almacen) {
  const $ = (x) => document.getElementById(x);
  const repo = new Proyectos(almacen);
  let id = null;
  let ficha = null;
  let generacion = 0;
  let valores = null;        // {fondo: {no, auto, poli}, estirado: {auto, asinh, ght}, color: {si}, curvas: {si}}
  let metodos = null;        // {fondo: 'no', estirado: 'auto', color: 'si', curvas: 'si'}
  let base = null;           // {clave, id, archivo, dim: [w, h], previa: [w, h], pcc, nitidez, ruido} de la copia reducida lista
  let copias = new Map();    // clave → base: las copias reducidas ya preparadas (G6b)
  let usos = 0;              // reloj para saber qué copia se usó hace más tiempo
  let nBases = 0;            // copias preparadas con el motor (para las pruebas: deshacer no las rehace)
  let pila = null;           // PilaAjustes: los ajustes, para deshacer (G6b)
  let marcaResultado = null; // fecha de resultado.fit: si cambia (se volvió a procesar), fuera las copias
  let baseFallida = null;    // clave de la última copia que no se pudo preparar (no se reintenta sola)
  let calibracion = 'no';    // color fotométrico elegido: 'no' | 'pcc'
  let pccPosible = null;     // {ok, marca} o {motivo: 'mono' | 'sin-astrometria' | 'sin-catalogos' | 'ilegible'}
  let calculando = false;
  let pendiente = false;     // hay un cambio que la vista previa en pantalla aún no refleja
  let temporizador = null;
  let urlPrevia = null;
  let aplicando = false;
  let nPrevias = 0;          // vistas previas calculadas (para las pruebas: el retardo agrupa)
  let nAplicados = 0;        // veces que se aplicó al resultado (para las pruebas)
  let error = null;          // {titulo, detalle}
  let aplicado = null;       // texto del último «Aplicar» en esta visita
  let trabajo = null;        // lo largo que está haciendo el motor: {que: 'nitidez'|'ruido'|'aplicar', fraccion, texto}
  let cancelando = false;    // se pidió cancelar: los comandos que falten no se mandan
  let aviso = null;          // texto tras cancelar
  let herramienta = 'ver';   // de la zona: 'pintar' | 'borrar' | 'ver'
  let radio = PINCEL.defecto;
  let tinte = true;          // la zona teñida, a la vista
  let zonaHecha = {};        // la última máscara: {trazos, borde, w, h, m, cubierta}

  const carpeta = () => `/opfs/proyectos/${id}`;
  const paso = (k) => ({ metodo: metodos[k], ...valores[k][metodos[k]] });
  const edicion = () => Object.fromEntries(Object.keys(PASOS).map((k) => [k, paso(k)]));
  // ids: los del estirado son los de E10 (editar-metodo, editar-controles, editar-<param>…)
  const prefijo = (k) => (k === 'estirado' ? 'editar' : `editar-${k}`);
  const catalogo = (k) => PASOS[k].metodos[metodos[k]];
  const dueño = {
    nombre: '', registro: () => {},
    progreso: (e) => {
      if (!trabajo) return;
      trabajo.fraccion = e.fraccion;
      if (e.texto) trabajo.texto = e.texto.trim();
      pintarProgreso();
    },
  };
  const visible = () => vistaActual() === 'editar';
  const pccActivo = () => calibracion === 'pcc' && Boolean(pccPosible?.ok);
  const nitidez = () => paso('nitidez');
  const ruido = () => paso('ruido');
  const claveBase = () => `${id}|${pccActivo() ? 'pcc' : 'no'}|${JSON.stringify(nitidez())}|${JSON.stringify(ruido())}`;
  const baseLista = () => Boolean(base && base.clave === claveBase());
  const tres = (x) => x.toFixed(3).replace('.', ',');

  // ── pintar ────────────────────────────────────────────────────────────────
  function formato(p, v) {
    const dec = p.paso >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(p.paso)));
    return `${v.toFixed(dec).replace('.', ',')}${p.unidad ? ` ${p.unidad}` : ''}`;
  }

  const NOMBRES = { humano: t('Luminancia'), par: t('Luminancia par'), independiente: t('Por canal'),
    todos: 'RGB', luminancia: t('Luminancia'), saturacion: t('Saturación'), estrellas: t('De las estrellas'), gauss: t('Gaussiana'),
    flexible: t('Flexible'), plano: t('Plano'), curvo: t('Curvo'),
    dentro: t('En lo pintado'), fuera: t('En el resto') };

  const VACIO = { fondo: t('El fondo se deja como está.'), nitidez: t('Las estrellas se dejan como están.'), ruido: t('El ruido se deja como está.'), zona: t('Todo se edita por igual.') };

  function construirControles(paso) {
    const m = catalogo(paso);
    const pre = prefijo(paso);
    const filas = [];
    const deslizador = ([k, p]) => {
      const entrada = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1000, step: 1, id: `${pre}-${k}` });
      entrada.dataset.param = k;
      const salida = Object.assign(document.createElement('output'), { htmlFor: entrada.id });
      const etiqueta = Object.assign(document.createElement('label'), { htmlFor: entrada.id, textContent: p.etiqueta });
      const fila = document.createElement('div');
      fila.className = 'deslizador';
      fila.append(etiqueta, salida, entrada);
      filas.push(fila);
    };
    const opcion = ([k, o]) => {
      const fila = document.createElement('div');
      fila.className = 'opcion-edicion';
      if (o.valores) {
        fila.append(Object.assign(document.createElement('span'), { className: 'nota etiqueta', textContent: o.etiqueta }));
        const n = Object.keys(o.valores).length;
        const grupo = Object.assign(document.createElement('div'), { className: `elegir-tipo ${n === 2 ? 'dos' : 'tres'}` });
        grupo.setAttribute('role', 'group');
        grupo.setAttribute('aria-label', o.etiqueta);
        for (const v of Object.keys(o.valores)) {
          const b = Object.assign(document.createElement('button'), { type: 'button', textContent: NOMBRES[v] ?? v });
          Object.assign(b.dataset, { opcion: k, valor: v });
          grupo.append(b);
        }
        fila.append(grupo);
      } else {
        const caja = Object.assign(document.createElement('input'), { type: 'checkbox', id: `${pre}-${k}` });
        caja.dataset.opcion = k;
        fila.append(caja, Object.assign(document.createElement('label'), { htmlFor: caja.id, textContent: o.etiqueta }));
      }
      filas.push(fila);
    };
    const opciones = Object.entries(m.opciones);
    opciones.filter(([, o]) => o.primero).forEach(opcion);
    if (m.listas?.includes('trazos')) filas.push(...filasPincel());
    Object.entries(m.parametros).forEach(deslizador);
    opciones.filter(([, o]) => !o.primero).forEach(opcion);
    if (m.listas?.includes('puntos')) filas.push(...filasPuntos());
    if (metodos[paso] === 'no' && VACIO[paso]) {
      filas.push(Object.assign(document.createElement('p'), { className: 'nota', textContent: VACIO[paso] }));
    }
    $(`${pre}-controles`).replaceChildren(...filas);
  }

  /** Con «A mano»: qué hacer, cuántos puntos hay y los botones. */
  function filasPuntos() {
    const p = (id, texto) => Object.assign(document.createElement('p'), { className: 'nota', id, textContent: texto });
    const botones = Object.assign(document.createElement('div'), { className: 'botones' });
    for (const [rol, texto] of [['puntos-repartir', t('Repartir 12 puntos')], ['puntos-borrar', t('Quitar todos')]]) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: texto });
      b.dataset.rol = rol;
      botones.append(b);
    }
    const cuenta = p('editar-fondo-cuenta', '');
    cuenta.setAttribute('role', 'status');
    return [p('editar-fondo-ayuda', t('Toca la foto donde solo haya cielo para poner un punto; arrástralo para moverlo y tócalo para quitarlo. Con el lápiz, la lupa aparece antes de tocar y su botón borra.')), cuenta, botones];
  }

  /** Con «Pintar»: la herramienta, el tamaño del pincel y cuánto hay pintado. */
  function filasPincel() {
    const grupo = Object.assign(document.createElement('div'), { className: 'elegir-tipo tres' });
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', t('Pincel'));
    for (const [v, texto] of [['pintar', t('Pincel')], ['borrar', t('Goma')], ['ver', t('Ver la foto')]]) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: texto });
      b.dataset.herramienta = v;
      grupo.append(b);
    }
    const entrada = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1000, step: 1, id: 'editar-zona-pincel' });
    entrada.dataset.rol = 'pincel';
    const fila = Object.assign(document.createElement('div'), { className: 'deslizador' });
    fila.append(Object.assign(document.createElement('label'), { htmlFor: entrada.id, textContent: t('Tamaño del pincel') }),
      Object.assign(document.createElement('output'), { htmlFor: entrada.id }), entrada);
    const cuenta = Object.assign(document.createElement('p'), { className: 'nota', id: 'editar-zona-cuenta' });
    cuenta.setAttribute('role', 'status');
    const botones = Object.assign(document.createElement('div'), { className: 'botones' });
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t('Borrar lo pintado') });
    b.dataset.rol = 'zona-borrar';
    botones.append(b);
    return [grupo, fila, cuenta, botones];
  }

  const conZona = () => Boolean(valores) && metodos.zona === 'si';
  /** La máscara terminada al tamaño w×h (el de la vista previa), y qué parte de la foto cubre. */
  function mascaraZona(dim) {
    const { trazos, borde } = valores.zona.si;
    const [w, h] = dim;
    if (zonaHecha.trazos !== trazos || zonaHecha.borde !== borde || zonaHecha.w !== w || zonaHecha.h !== h) {
      const m = pincel.mascara(trazos, borde, dim);
      zonaHecha = { trazos, borde, w, h, m, cubierta: parteCubierta(m) };
    }
    return zonaHecha;
  }
  function pintarZona() {
    pincel.pintar({ activa: conZona() && herramienta !== 'ver' && !aplicando && Boolean(base) && $('editar-previa').hasAttribute('src'), tinte, dim: base?.previa });
    if (!conZona() || !$('editar-zona-cuenta')) return;
    const { trazos } = valores.zona.si;
    for (const b of $('editar-zona-controles').querySelectorAll('[data-herramienta]')) b.setAttribute('aria-pressed', String(b.dataset.herramienta === herramienta));
    const e = $('editar-zona-pincel');
    if (document.activeElement !== e) e.value = String(aPosicion(PASO_PINCEL, radio));
    const texto = `${(radio * 200).toFixed(radio < 0.05 ? 1 : 0).replace('.', ',')} %`;   // el diámetro
    e.previousElementSibling.textContent = texto;
    e.setAttribute('aria-valuetext', texto);
    const hay = hayPintado(trazos);
    const parte = hay && base?.previa[0] ? mascaraZona(base.previa).cubierta * 100 : 0;
    $('editar-zona-cuenta').textContent = !hay ? t('Todavía no hay nada pintado. Con el lápiz, apretar más engorda el trazo y su botón borra.')
      : trazos.length >= MAX_TRAZOS ? t('{n} trazos, el máximo: borra lo pintado para seguir.', { n: trazos.length })
        : t('Pintado: el {p} % de la foto.', { p: parte < 1 ? '< 1' : Math.round(parte) }) +
          ($('editar-comandos').textContent.includes('clear_mask') ? '' : ` ${t('Mueve el brillo, el contraste o la saturación para cambiarlo.')}`);
    $('editar-zona-controles').querySelector('[data-rol="zona-borrar"]').disabled = !trazos.length;
  }
  function ponerTrazos(trazos) {
    valores.zona.si = { ...valores.zona.si, trazos };
    guardar();
    pedirPrevia(true);
  }
  /** Escribe la máscara para los comandos, si la usan, al tamaño de la imagen cargada. */
  async function escribirZona(motor, comandos, dim) {
    if (!comandos.includes('clear_mask')) return;
    const { m, w, h } = mascaraZona(base.previa);
    await motor.escribir(`${carpeta()}/${ARCHIVO_MASCARA}`, fitsMascara(m, w, h, ...(dim ?? [w, h])));
  }

  const aMano = () => Boolean(valores) && metodos.fondo === 'mano';
  function pintarPuntos() {
    capa.pintar({ activa: aMano() && !(conZona() && herramienta !== 'ver') && !aplicando && Boolean(base) && $('editar-previa').hasAttribute('src'), dim: base?.previa });
    if (!aMano() || !$('editar-fondo-cuenta')) return;
    const { puntos, forma } = valores.fondo.mano;
    const faltan = puntosNecesarios(forma) - puntos.length;
    $('editar-fondo-cuenta').textContent = faltan > 0
      ? t('{n} de {minimo} puntos: con menos, el fondo se deja como está.', { n: puntos.length, minimo: puntosNecesarios(forma) })
      : puntos.length >= MAX_PUNTOS ? t('{n} puntos, el máximo.', { n: puntos.length }) : t('{n} puntos.', { n: puntos.length });
    $('editar-fondo-controles').querySelector('[data-rol="puntos-borrar"]').disabled = !puntos.length;
  }
  function ponerPuntos(puntos) {
    valores.fondo.mano = { ...valores.fondo.mano, puntos };
    guardar();
    pedirPrevia(true);
  }

  function pintarControles(paso) {
    const m = catalogo(paso);
    const v = valores[paso][metodos[paso]];
    const pre = prefijo(paso);
    for (const [k, p] of Object.entries(m.parametros)) {
      const e = $(`${pre}-${k}`);
      if (!e) continue;
      if (document.activeElement !== e || e.dataset.pos === undefined) e.value = String(aPosicion(p, v[k]));
      e.previousElementSibling.textContent = formato(p, v[k]);
      e.setAttribute('aria-valuetext', formato(p, v[k]));
      if (p.soloSi) e.parentElement.hidden = !Object.entries(p.soloSi).every(([o, x]) => v[o] === x);
    }
    for (const el of $(`${pre}-controles`).querySelectorAll('[data-opcion]')) {
      if (el.type === 'checkbox') el.checked = Boolean(v[el.dataset.opcion]);
      else el.setAttribute('aria-pressed', String(v[el.dataset.opcion] === el.dataset.valor));
    }
    const grupo = $(`${pre}-metodo`);
    if (grupo) for (const b of grupo.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.valor === metodos[paso]));
  }

  /** La curva (con la misma interpolación que Siril) y sus tres puntos, en el SVG. */
  function pintarCurva() {
    let puntos;
    try { puntos = puntosCurva(paso('curvas')); } catch { return; }
    const f = splineCurva(puntos);
    const a = (x, y) => `${(x * 100).toFixed(2)} ${(100 - y * 100).toFixed(2)}`;
    $('editar-curva-linea').setAttribute('d', `M${Array.from({ length: 101 }, (_, i) => a(i / 100, f(i / 100))).join(' L')}`);
    const marcas = $('editar-curva-puntos').children;
    puntos.slice(1, -1).forEach(([x, y], i) => {
      marcas[i].setAttribute('cx', (x * 100).toFixed(2));
      marcas[i].setAttribute('cy', (100 - y * 100).toFixed(2));
    });
  }

  /** La tarjeta del color fotométrico: qué falta, o los factores que aplicó Siril. */
  function pintarPcc(listo) {
    const posible = Boolean(pccPosible?.ok);
    const elegido = pccActivo() ? 'pcc' : 'no';
    for (const b of $('editar-pcc-metodo').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.pcc === elegido));
      b.disabled = aplicando || (b.dataset.pcc === 'pcc' && !posible);
    }
    const falta = pccPosible && !posible ? {
      mono: [t('La foto es en blanco y negro: el color fotométrico es solo para fotos en color.')],
      'sin-astrometria': [t('Primero hay que resolver la astrometría (qué parte del cielo es la foto).'), t('Resolver la astrometría'), `#/astrometria/${encodeURIComponent(id ?? '')}`],
      'sin-catalogos': [t('Faltan los catálogos de estrellas (39 MB, una vez).'), t('Descargarlos en Ajustes'), '#/ajustes'],
      ilegible: [t('No se pudo leer la cabecera del resultado.')],
    }[pccPosible.motivo] : null;
    $('editar-pcc-falta').hidden = !falta;
    $('editar-pcc-falta-texto').textContent = falta?.[0] ?? '';
    $('editar-pcc-ir').hidden = !falta?.[1];
    $('editar-pcc-ir').textContent = falta?.[1] ?? '';
    if (falta?.[2]) $('editar-pcc-ir').href = falta[2];
    let estado = '';
    if (pccActivo() && listo && base.pcc) {
      const k = base.pcc.factores;
      estado = t('Siril midió {n} estrellas y aplica estos factores: R {r} · G {g} · B {b}.',
        { n: base.pcc.estrellas ?? '?', r: tres(k[0]), g: tres(k[1]), b: tres(k[2]) }).replace(/([RGB]) (\d)/g, '$1\u00a0$2');
      if (base.pcc.aviso === 'pocas') estado += ` ${t('Son pocas estrellas: el color puede no ser fiable.')}`;
    } else if (pccActivo() && baseFallida !== claveBase()) estado = t('Midiendo el color de las estrellas…');
    $('editar-pcc-estado').textContent = estado;
    $('editar-pcc-estado').hidden = !estado;
    $('editar-pcc').dataset.estado = !pccPosible ? 'comprobando' : !posible ? pccPosible.motivo
      : !pccActivo() ? 'no' : listo ? 'aplicado' : baseFallida === claveBase() ? 'fallo' : 'midiendo';
  }

  function pintar() {
    let comandos = '';
    try {
      comandos = [...comandosCalibracion({ metodo: pccActivo() ? 'pcc' : 'no' }), ...comandosNitidez(nitidez()), ...comandosLimpieza(ruido()), ...comandosEdicion(edicion())].join('\n');
    } catch (e) { comandos = e.message; }
    $('editar-comandos').textContent = comandos;
    const motor = motorActual();
    const otro = ocupadoPor();
    let motivo = null;
    if (!motor) motivo = t('Esperando a que arranque el motor de Siril…');
    else if (motor.almacenamiento !== 'opfs') motivo = t('Editar necesita el disco del navegador (OPFS), y este navegador no lo permite (¿navegación privada?).');
    else if (otro && otro !== dueño) motivo = t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre });
    $('editar-ocupado').hidden = !motivo;
    $('editar-ocupado').textContent = motivo ?? '';
    const listo = baseLista();
    $('editar-aplicar').disabled = !listo || aplicando || calculando || Boolean(motivo);
    $('editar-aplicar').textContent = aplicando ? t('Aplicando…') : t('Aplicar al resultado');
    $('editar-calculando').hidden = !(calculando || (pendiente && listo)) && listo;
    $('editar-calculando').textContent = listo ? t('Calculando…') : trabajo?.que === 'nitidez' ? t('Afinando las estrellas…')
      : trabajo?.que === 'ruido' ? t('Quitando el ruido…') : t('Preparando la vista previa…');
    $('editar-estado').textContent = !listo ? '' : base.previa[0] < base.dim[0]
      ? t('Vista previa reducida a {a}×{b}; «Aplicar» trabaja con el resultado entero ({ancho}×{alto}).',
        { a: base.previa[0], b: base.previa[1], ancho: base.dim[0], alto: base.dim[1] })
      : t('Vista previa a tamaño real ({ancho}×{alto}).', { ancho: base.dim[0], alto: base.dim[1] });
    $('editar-error').hidden = !error;
    if (error) {
      pintarFallo('editar', error, { almacenamiento: motorActual()?.almacenamiento });
    }
    $('editar-resultado').hidden = !(aplicado || aviso);
    $('editar-resultado').textContent = aviso ?? aplicado ?? '';
    $('editar-resultado').dataset.aplicados = String(nAplicados);
    $('editar-bajar').hidden = !aplicado;
    $('editar-ver').hidden = !aplicado;
    $('editar-ver').href = `#/visor/${encodeURIComponent(id ?? '')}`;
    $('editar-exportar').hidden = !aplicado;
    $('editar-exportar').href = `#/exportar/${encodeURIComponent(id ?? '')}`;
    $('editar-previa').dataset.previas = String(nPrevias);
    $('editar-previa').dataset.bases = String(nBases);
    pintarDeshacer();
    $('editar-previa').dataset.listo = listo && !calculando && !pendiente ? 'si' : 'no';
    if (valores) {
      for (const k of Object.keys(PASOS)) pintarControles(k);
      pintarCurva();
      pintarPuntos();
      pintarZona();
      pintarPcc(listo);
      pintarNitidez(listo);
      pintarRuido(listo);
    }
    pintarProgreso();
  }

  /** «Deshacer» y «Rehacer»: activos si hay adónde volver; el título dice qué tarjetas cambian. */
  function pintarDeshacer() {
    const n = pila?.cuantos ?? { deshacer: 0, rehacer: 0 };
    const nombres = (que) => que.map((k) => (k === 'pcc' ? t('Color fotométrico') : PASOS[k]?.nombre ?? k)).join(', ');
    for (const [b, cuantos, otro, texto] of [['editar-deshacer', n.deshacer, -1, t('Deshacer')], ['editar-rehacer', n.rehacer, 1, t('Rehacer')]]) {
      const boton = $(b);
      boton.disabled = !cuantos || aplicando || !valores;
      const destino = cuantos ? pila.pasos[pila.i + otro] : null;
      const que = destino ? cambiosEntre(pila.pasos[pila.i], destino) : [];
      boton.title = que.length ? `${texto}: ${nombres(que)}` : texto;
      boton.dataset.pasos = String(cuantos);
    }
  }

  /** Barra de progreso y «Cancelar» mientras el motor hace algo largo (nitidez o aplicar). */
  function pintarProgreso() {
    $('editar-progreso').hidden = !trabajo;
    $('editar-cancelar').disabled = cancelando;
    $('editar-cancelar').textContent = cancelando ? t('Cancelando…') : t('Cancelar');
    if (!trabajo) return;
    const f = trabajo.fraccion >= 0 ? Math.min(1, trabajo.fraccion) : 0;
    $('editar-barra').style.width = trabajo.fraccion >= 0 ? `${Math.round(f * 100)}%` : '';
    $('editar-barra').parentElement.classList.toggle('indeterminada', !(trabajo.fraccion >= 0));
    const que = { aplicar: t('Aplicando al resultado entero'), ruido: t('Quitando el ruido de la vista previa') }[trabajo.que] ?? t('Afinando las estrellas de la vista previa');
    $('editar-progreso-texto').textContent = [que, trabajo.fraccion >= 0 ? `${Math.round(f * 100)} %` : ''].filter(Boolean).join(' · ');
  }

  /** Lo que hizo la nitidez en la copia de la vista previa. */
  function pintarNitidez(listo) {
    const n = nitidez();
    let texto = '';
    if (n.metodo !== 'no' && listo && base.nitidez) {
      const b = base.nitidez;
      texto = b.estrellas
        ? t('Siril midió la forma de las estrellas en {n} de ellas y tardó {s} s en la vista previa.', { n: b.estrellas, s: (b.ms / 1000).toFixed(1).replace('.', ',') })
        : t('Con la PSF gaussiana, {s} s en la vista previa.', { s: (b.ms / 1000).toFixed(1).replace('.', ',') });
    }
    $('editar-nitidez-estado').textContent = texto;
    $('editar-nitidez-estado').hidden = !texto;
    $('editar-paso-nitidez').dataset.estado = n.metodo === 'no' ? 'no' : listo ? 'lista' : baseFallida === claveBase() ? 'fallo' : 'calculando';
  }

  /** Lo que hizo la reducción de ruido en la copia de la vista previa. */
  function pintarRuido(listo) {
    const r = ruido();
    let texto = '';
    if (r.metodo !== 'no' && listo && base.ruido) {
      const b = base.ruido;
      const s = (b.ms / 1000).toFixed(1).replace('.', ',');
      texto = b.queda != null
        ? t('Queda el {p} % del ruido del fondo; {s} s en la vista previa.', { p: Math.round(b.queda * 100), s })
        : t('{s} s en la vista previa.', { s });
    }
    $('editar-ruido-estado').textContent = texto;
    $('editar-ruido-estado').hidden = !texto;
    $('editar-paso-ruido').dataset.estado = r.metodo === 'no' ? 'no' : listo ? 'lista' : baseFallida === claveBase() ? 'fallo' : 'calculando';
  }

  // ── motor ─────────────────────────────────────────────────────────────────
  const cancelado = () => Object.assign(new Error(t('cancelado')), { codigo: 'cancelado' });
  async function ejecutar(motor, linea) {
    if (cancelando) throw cancelado();
    const r = await motor.ejecutar(linea);
    // aun cancelada, la deconvolución dice «succeeded»: lo que vale es que se pidió cancelar
    if (cancelando || r.estado === 'cancelado') throw cancelado();
    if (r.estado !== 'ok') {
      const reg = r.registro ?? [];
      const rojas = reg.filter((x) => x.color === 'red' || x.color === 'rojo').map((x) => x.texto);
      const e = new Error(t('Siril no pudo ejecutar «{linea}»', { linea }));
      e.detalle = (rojas.length ? rojas : reg.slice(-6).map((x) => x.texto)).slice(-6).join('\n');
      throw e;
    }
    return r;
  }
  const dimensiones = (r) => {
    const m = r.registro.map((e) => /(\d+)x(\d+) pixels/.exec(e.texto)).find(Boolean);
    return m ? [Number(m[1]), Number(m[2])] : null;
  };

  /** Con el motor ocupado por esta pantalla, ejecuta fn(motor). Sin motor libre, no hace nada. */
  async function conMotor(fn) {
    const motor = motorActual();
    if (!motor || motor.almacenamiento !== 'opfs') return false;
    dueño.nombre = t('editando «{nombre}»', { nombre: ficha?.nombre ?? '' });
    // ya lo está usando esta pantalla (aplicar, o la copia de la vista previa): no se mezclan
    if (ocupadoPor() === dueño || !ocupar(dueño)) return false;
    try {
      await fn(motor);
      return true;
    } finally {
      soltar(dueño);
    }
  }

  /** ¿Se puede hacer pcc? Resultado en color (3 planos), con WCS y catálogos instalados. */
  async function comprobarPcc() {
    const cab = await cabeceraFits(await almacen.archivo(`proyectos/${id}/resultado.fit`)).catch(() => null);
    if (!cab) return { motivo: 'ilegible' };
    if (Number(cab.NAXIS) < 3 || Number(cab.NAXIS3) !== 3) return { motivo: 'mono' };
    if (!/^RA---TAN/.test(cab.CTYPE1 ?? '')) return { motivo: 'sin-astrometria' };
    const cat = await estadoCatalogos(almacen).catch(() => ({ instalados: false }));
    if (!cat.instalados) return { motivo: 'sin-catalogos' };
    return { ok: true, marca: cat.marca };
  }

  /** pcc sobre la imagen cargada: devuelve lo que leyó leerPcc o lanza un error explicado. */
  async function medirPcc(motor) {
    for (const c of comandosCatalogos(pccPosible.marca)) await ejecutar(motor, c);
    const r = await motor.ejecutar('pcc');
    const info = leerPcc((r.registro ?? []).map((x) => x.texto));
    if (r.estado !== 'ok' || info.error) {
      await motor.ejecutar('close').catch(() => {});
      const e = new Error(t('el color fotométrico (PCC) falló'));
      e.detalle = info.error ?? (r.registro ?? []).slice(-6).map((x) => x.texto).join('\n');
      e.ayuda = t('PCC necesita estrellas que se puedan medir y que estén en el catálogo. Con pocas estrellas (nubes, foto muy corta) puede fallar: edita sin color fotométrico.');
      throw e;
    }
    return info;
  }

  /** La nitidez sobre la imagen cargada: la PSF (comprobada: sin estrellas, rl haría una
   *  estimación a ciegas) y la deconvolución. Devuelve {estrellas, ms}. */
  async function afinar(motor, comandos, propio) {
    if (!comandos.length) return null;
    const t0 = performance.now();
    trabajo = propio;
    pintarProgreso();
    const r = await ejecutar(motor, comandos[0]);
    const psf = leerPsf(r.registro.map((x) => x.texto));
    if (psf.error) {
      await motor.ejecutar('close').catch(() => {});
      const e = new Error(t('no se pudo medir la forma de las estrellas'));
      e.detalle = psf.error;
      e.ayuda = t('Siril necesita estrellas brillantes sin saturar para medir la PSF. Prueba con «Gaussiana» y su ancho, o sin nitidez.');
      throw e;
    }
    const d = await ejecutar(motor, comandos[1]);
    const hecha = leerAplicada(d.registro.map((x) => x.texto));
    if (hecha.error) {
      const e = new Error(t('la deconvolución no terminó'));
      e.detalle = hecha.error;
      throw e;
    }
    return { estrellas: psf.estrellas, ms: Math.round(performance.now() - t0) };
  }

  /** La reducción de ruido sobre la imagen cargada. medir: además el ruido del fondo antes y
   *  después (bgnoise, unos milisegundos; el que escribe NL-Bayes no sirve para comparar: lo mide
   *  con la imagen recortada a [0, 1] y antes de mezclar con -mod). Devuelve {queda, ms}. */
  async function limpiar(motor, comandos, propio, medir) {
    if (!comandos.length) return null;
    const t0 = performance.now();
    if (propio.que !== 'aplicar') propio.que = 'ruido';
    propio.fraccion = -1;
    trabajo = propio;
    pintar();
    const ruidoFondo = async () => {
      const bg = leerBgnoise((await ejecutar(motor, 'bgnoise')).registro.map((x) => x.texto));
      return bg ? bg.reduce((a, b) => a + b, 0) / bg.length : null;
    };
    const antes = medir ? await ruidoFondo() : null;
    const r = await ejecutar(motor, comandos[0]);
    const hecha = leerRuido(r.registro.map((x) => x.texto));
    if (hecha.error) {
      const e = new Error(t('la reducción de ruido no terminó'));
      e.detalle = hecha.error;
      throw e;
    }
    const ms = Math.round(performance.now() - t0);
    const despues = medir ? await ruidoFondo() : null;
    return { queda: antes > 0 && despues != null ? despues / antes : null, ms };
  }

  /** Dónde guardar una copia nueva: un hueco libre o el de la que se usó hace más tiempo. */
  function hueco() {
    const ocupados = new Set([...copias.values()].map((c) => c.hueco));
    for (let i = 0; i < MAX_COPIAS; i++) if (!ocupados.has(i)) return i;
    const vieja = [...copias.values()].filter((c) => c !== base).sort((a, b) => a.uso - b.uso)[0];
    copias.delete(vieja.clave);
    return vieja.hueco;
  }

  async function preparar(gen) {
    const clave = claveBase();
    if (base?.clave === clave || baseFallida === clave) return;
    if (aplicando) return;
    const guardada = copias.get(clave);
    if (guardada) {
      // ya preparada (deshacer, o volver a un ajuste de antes): no se recalcula
      guardada.uso = ++usos;
      base = guardada;
      error = null;
      previa();
      pintar();
      return;
    }
    const pcc = pccActivo();
    const n = nitidez();
    const rd = ruido();
    const propio = { que: 'nitidez', fraccion: -1, texto: '' };
    cancelando = false;
    const copia = async (motor) => {
      await ejecutar(motor, `cd ${carpeta()}`);
      const dim = dimensiones(await ejecutar(motor, 'load resultado'));
      const info = pcc ? await medirPcc(motor) : null;
      let previa = dim, f = 1;
      if (dim && Math.max(...dim) > LADO_PREVIA) {
        await ejecutar(motor, `resample -maxdim=${LADO_PREVIA}`);
        f = LADO_PREVIA / Math.max(...dim);
        previa = dim.map((x) => Math.max(1, Math.round(x * f)));
      }
      // la nitidez, en la copia reducida (la PSF gaussiana, a su escala)
      const afinada = await afinar(motor, comandosNitidez(n, f), propio);
      // y el ruido, después
      const limpia = await limpiar(motor, comandosLimpieza(rd), propio, true);
      const h = hueco();
      const archivo = h ? `edicion-base-${h + 1}` : 'edicion-base';
      await ejecutar(motor, `save ${archivo}`);
      await ejecutar(motor, 'close');
      if (gen === generacion) {
        base = { clave, id, archivo, hueco: h, uso: ++usos, dim: dim ?? [0, 0], previa: previa ?? [0, 0], pcc: info, nitidez: afinada, ruido: limpia };
        copias.set(clave, base);
        nBases++;
        if (clave === claveBase()) error = null;
      }
    };
    const sinCopia = (e) => {
      if (e.codigo === 'cancelado') {
        // cancelada la nitidez o el ruido de la vista previa: se quita y se prepara sin ello
        if (gen === generacion) {
          const k = propio.que === 'ruido' ? 'ruido' : 'nitidez';
          metodos[k] = 'no';
          construirControles(k);
          // el cambio cancelado no queda como paso para deshacer
          pila?.sustituir(instantanea());
          guardar();
          aviso = k === 'ruido' ? t('Reducción de ruido cancelada.') : t('Nitidez cancelada.');
        }
        return;
      }
      if (gen === generacion) {
        baseFallida = clave;
        error = { titulo: t('No se pudo preparar la vista previa: {error}.', { error: e.message }), detalle: e.detalle ?? '', ...(e.ayuda ? { ayuda: e.ayuda } : {}) };
      }
    };
    // antes de soltar el motor: al quedar libre se prepara lo que falte, y con los ajustes de
    // antes repetía lo que se acaba de cancelar, o lo que falló
    const ok = await conMotor((motor) => copia(motor).catch(sinCopia));
    // solo el progreso de esta copia (al soltar el motor puede haber empezado otra cosa)
    if (trabajo === propio) { trabajo = null; cancelando = false; }
    if (gen !== generacion) return;
    if (ok && baseLista()) previa();
    else if (ok && !baseLista() && ocupadoPor() === null) preparar(gen);   // cambió mientras tanto
    pintar();
  }

  function pedirPrevia(ya) {
    pendiente = true;
    clearTimeout(temporizador);
    if (ya) previa();
    else temporizador = setTimeout(previa, RETARDO);
    pintar();
  }

  async function previa() {
    clearTimeout(temporizador);
    if (calculando || !baseLista()) return;
    let comandos;
    try {
      comandos = comandosEdicion(edicion());
    } catch (e) {
      error = { titulo: e.message, detalle: '' };
      pendiente = false;
      pintar();
      return;
    }
    calculando = true;
    pendiente = false;
    pintar();
    const gen = generacion;
    try {
      const hecho = await conMotor(async (motor) => {
        await ejecutar(motor, `cd ${carpeta()}`);
        await escribirZona(motor, comandos, dimensiones(await ejecutar(motor, `load ${base.archivo}`)));
        for (const c of comandos) await ejecutar(motor, c);
        await ejecutar(motor, 'savejpg edicion-previa 90');
        await ejecutar(motor, 'close');
        const jpg = await motor.leer(`${carpeta()}/edicion-previa.jpg`);
        if (gen !== generacion) return;
        if (urlPrevia) URL.revokeObjectURL(urlPrevia);
        urlPrevia = URL.createObjectURL(new Blob([jpg], { type: 'image/jpeg' }));
        $('editar-previa').src = urlPrevia;
        await $('editar-previa').decode().catch(() => {});
        nPrevias++;
        error = null;
      });
      if (!hecho) pendiente = true;   // motor ocupado: se repite cuando quede libre
    } catch (e) {
      error = { titulo: t('No se pudo calcular la vista previa: {error}.', { error: e.message }), detalle: e.detalle ?? '' };
    } finally {
      calculando = false;
    }
    if (pendiente && gen === generacion && ocupadoPor() === null) previa();
    else pintar();
  }

  async function aplicar() {
    let comandos, nit, limp;
    try {
      comandos = comandosEdicion(edicion());
      nit = comandosNitidez(nitidez());
      limp = comandosLimpieza(ruido());
    } catch (e) { error = { titulo: e.message, detalle: '' }; pintar(); return; }
    aplicando = true;
    cancelando = false;
    error = null;
    aviso = null;
    trabajo = { que: 'aplicar', fraccion: -1, texto: '' };
    pintar();
    const e = edicion();
    const pcc = pccActivo();
    try {
      const hecho = await conMotor(async (motor) => {
        await ejecutar(motor, `cd ${carpeta()}`);
        const dim = dimensiones(await ejecutar(motor, 'load resultado'));
        const info = pcc ? await medirPcc(motor) : null;
        e.calibracion = info ? { metodo: 'pcc', factores: info.factores, fondo: info.fondo, estrellas: info.estrellas } : { metodo: 'no' };
        await afinar(motor, nit, trabajo);
        await limpiar(motor, limp, trabajo, false);
        await escribirZona(motor, comandos, dim);
        for (const c of comandos) await ejecutar(motor, c);
        // a partir de aquí ya no se cancela: lo que se guarda va entero
        trabajo = null;
        pintarProgreso();
        await ejecutar(motor, 'save editado');
        if (dim && Math.max(...dim) > MAX_VISTA) await ejecutar(motor, `resample -maxdim=${MAX_VISTA}`);
        await ejecutar(motor, 'savejpg vista 90');
        await ejecutar(motor, 'close');
      });
      if (!hecho) {
        aviso = t('El motor estaba ocupado: vuelve a pulsar «Aplicar» cuando termine.');
        return;
      }
      await guardar({ aplicado: { ...e, comandos: [...comandosCalibracion(e.calibracion), ...nit, ...limp, ...comandos] } });
      aplicado = t('Aplicado al resultado: {pasos}. Guardado como editado.fit; el visor ya lo muestra.', { pasos: resumirEdicion(e).largo });
      nAplicados++;
    } catch (x) {
      if (x.codigo === 'cancelado') {
        aviso = t('Cancelado: el resultado editado no cambió.');
        await motorActual()?.ejecutar('close').catch(() => {});
      } else {
        error = { titulo: t('No se pudo aplicar: {error}.', { error: x.message }), detalle: x.detalle ?? '', ...(x.ayuda ? { ayuda: x.ayuda } : {}) };
      }
    } finally {
      aplicando = false;
      cancelando = false;
      trabajo = null;
      pintar();
    }
  }

  function cancelar() {
    if (!trabajo || cancelando) return;
    cancelando = true;
    motorActual()?.cancelar();
    pintarProgreso();
  }


  const instantanea = () => ({ metodos, valores, calibracion });

  async function guardar(extra = {}) {
    if (!id) return;
    // cada cambio terminado es un paso para deshacer (si no cambió nada, no se anota)
    if (pila && valores) pila.anotar(instantanea());
    let previo = {};
    try { previo = JSON.parse(await almacen.leerTexto(`proyectos/${id}/edicion.json`)); } catch { /* nuevo */ }
    delete previo.metodo;   // versión 1 (E10)
    const datos = { ...previo, version: 2, metodos, valores, calibracion, ...extra };
    await almacen.escribir(`proyectos/${id}/edicion.json`, JSON.stringify(datos, null, 1)).catch(() => {});
  }

  async function bajar() {
    const motor = motorActual();
    if (!motor) return;
    const datos = await motor.leer(`${carpeta()}/editado.fit`);
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([datos], { type: 'application/fits' })),
      download: nombreDescarga(`${ficha?.nombre ?? 'resultado'} editado`, 'fit'),
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }

  const capa = capaPuntos({ capa: $('editar-puntos'), img: $('editar-previa'), lupa: $('editar-lupa'),
    leer: () => valores?.fondo.mano.puntos ?? [], cambiar: ponerPuntos });
  const PASO_PINCEL = { ...PINCEL, paso: 0.0005, log: true };
  const pincel = capaPincel({ capa: $('editar-pincel'), lienzo: $('editar-zona-tinte'), anillo: $('editar-anillo'),
    img: $('editar-previa'), lupa: $('editar-lupa'),
    ajustes: () => ({ radio, borrar: herramienta === 'borrar', borde: valores?.zona.si.borde ?? 0 }),
    leer: () => valores?.zona.si.trazos ?? SIN_TRAZOS, cambiar: ponerTrazos,
    alTocar: () => { if (!tinte) { tinte = true; pintarZona(); } } });

  // ── eventos ───────────────────────────────────────────────────────────────
  // Un solo juego de escuchas para los cuatro pasos: cada tarjeta lleva data-paso.
  const vista = document.querySelector('.vista[data-vista="editar"]');
  const pasoDe = (el) => el.closest('[data-paso]')?.dataset.paso;
  const cambiar = (ev, ya) => {
    const el = ev.target;
    const k = pasoDe(el);
    if (!k || !valores) return;
    const m = metodos[k];
    if (el.dataset.rol === 'pincel') {
      radio = aValor(PASO_PINCEL, Number(el.value));
      pintarZona();
      return;
    }
    // al mover un ajuste de la zona, fuera el tinte: que se vea el resultado (con el borde, al revés)
    if (k === 'zona' && el.dataset.param) tinte = el.dataset.param === 'borde';
    if (k === 'fondo') herramienta = 'ver';
    if (el.dataset.param) {
      const p = catalogo(k).parametros[el.dataset.param];
      let v = { ...valores[k][m], [el.dataset.param]: aValor(p, Number(el.value)) };
      if (k === 'estirado' && m === 'ght') v = ajustarGht(v, el.dataset.param);
      valores[k][m] = v;
    } else if (el.dataset.opcion && el.type === 'checkbox') {
      valores[k][m] = { ...valores[k][m], [el.dataset.opcion]: el.checked };
    } else return;
    if (PASOS[k].base) {
      // la nitidez tarda: se rehace la copia al soltar, no mientras se arrastra
      if (ya) cambioBase();
      else pintarControles(k);
      return;
    }
    if (ya) guardar();
    if (k === 'curvas') pintarCurva();
    pedirPrevia(ya);
  };
  /** Cambió algo de la copia base (color fotométrico o nitidez): se prepara otra. */
  function cambioBase() {
    baseFallida = null;
    error = null;
    aviso = null;
    guardar();
    pendiente = true;
    preparar(generacion);
    pintar();
  }
  // mientras se arrastra: vista previa cuando se deja de mover; al soltar: enseguida
  vista.addEventListener('input', (ev) => cambiar(ev, false));
  vista.addEventListener('change', (ev) => cambiar(ev, true));
  vista.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    const k = b && pasoDe(b);
    if (!k || !valores) return;
    if (k === 'fondo') herramienta = 'ver';   // la vista previa es de una sola capa a la vez
    if (b.dataset.herramienta) {
      herramienta = b.dataset.herramienta;
      tinte = true;
      pintar();
      return;
    }
    if (k === 'zona' && b.dataset.rol === 'metodo') { herramienta = b.dataset.valor === 'si' ? 'pintar' : 'ver'; tinte = true; }
    if (b.dataset.rol === 'metodo') {
      if (b.dataset.valor === metodos[k]) return;
      metodos[k] = b.dataset.valor;
      construirControles(k);
    } else if (b.dataset.opcion) {
      valores[k][metodos[k]] = { ...valores[k][metodos[k]], [b.dataset.opcion]: b.dataset.valor };
    } else if (b.dataset.rol === 'puntos-repartir' || b.dataset.rol === 'puntos-borrar') {
      ponerPuntos(b.dataset.rol === 'puntos-repartir' ? repartir() : []);
      return;
    } else if (b.dataset.rol === 'zona-borrar') {
      ponerTrazos([]);
      return;
    } else if (b.dataset.rol === 'restablecer') {
      const v = pasoPorDefecto(k, metodos[k]);
      delete v.metodo;
      valores[k][metodos[k]] = v;
    } else return;
    if (PASOS[k].base) { cambioBase(); return; }
    guardar();
    pedirPrevia(true);
  });
  $('editar-pcc-metodo').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-pcc]');
    if (!b || b.disabled || !valores || b.dataset.pcc === calibracion) return;
    calibracion = b.dataset.pcc;
    cambioBase();
  });
  /** Vuelve a unos ajustes de la pila: los controles, y la copia o la vista previa que hagan falta. */
  function volverA(estado) {
    if (!estado || aplicando) return;
    const antes = claveBase();
    ({ metodos, valores, calibracion } = estado);
    for (const k of Object.keys(PASOS)) construirControles(k);
    aviso = null;
    if (claveBase() !== antes) { cambioBase(); return; }
    guardar();
    pedirPrevia(true);
  }
  const deshacer = () => { if (pila && !aplicando) volverA(pila.deshacer()); };
  const rehacer = () => { if (pila && !aplicando) volverA(pila.rehacer()); };
  $('editar-deshacer').addEventListener('click', deshacer);
  $('editar-rehacer').addEventListener('click', rehacer);
  document.addEventListener('keydown', (ev) => {
    if (!visible() || !valores || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    if (ev.target.closest?.('input:not([type="range"]):not([type="checkbox"]), textarea, [contenteditable]')) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' && !ev.shiftKey) deshacer();
    else if ((k === 'z' && ev.shiftKey) || k === 'y') rehacer();
    else return;
    ev.preventDefault();
  });
  $('editar-aplicar').addEventListener('click', aplicar);
  $('editar-cancelar').addEventListener('click', cancelar);
  $('editar-bajar').addEventListener('click', bajar);

  // ── abrir ─────────────────────────────────────────────────────────────────
  function valoresPorDefecto() {
    return Object.fromEntries(Object.entries(PASOS).map(([k, p]) => [k, Object.fromEntries(Object.keys(p.metodos).map((m) => {
      const v = pasoPorDefecto(k, m);
      delete v.metodo;
      return [m, v];
    }))]));
  }

  /** Lo guardado en edicion.json (versión 1 de E10: solo el estirado) sobre los valores por defecto. */
  function recuperar(guardado) {
    valores = valoresPorDefecto();
    metodos = Object.fromEntries(Object.entries(PASOS).map(([k, p]) => [k, p.defecto]));
    const previos = guardado?.version >= 2 ? guardado.valores ?? {} : { estirado: guardado?.valores ?? {} };
    const elegidos = guardado?.version >= 2 ? guardado.metodos ?? {} : { estirado: guardado?.metodo };
    for (const [k, p] of Object.entries(PASOS)) {
      for (const m of Object.keys(p.metodos)) Object.assign(valores[k][m], previos[k]?.[m] ?? {});
      if (p.metodos[elegidos[k]]) metodos[k] = elegidos[k];
    }
    valores.fondo.mano.puntos = puntosValidos(valores.fondo.mano.puntos);
    valores.zona.si.trazos = trazosValidos(valores.zona.si.trazos);
    herramienta = 'ver';
    calibracion = guardado?.calibracion === 'pcc' ? 'pcc' : 'no';
  }

  function sinResultado(texto, conEnlace) {
    // sin resultado no hay nada que editar: fuera las tarjetas de fondo, estirado, color… (E15)
    $('editar-cuerpo').closest('.vista').dataset.sinResultado = 'si';
    $('editar-vacio').hidden = false;
    $('editar-vacio-texto').textContent = texto;
    $('editar-ir-procesar').hidden = !conEnlace;
    $('editar-cuerpo').hidden = true;
  }

  /** Mientras se carga el proyecto, los controles son los de antes: que no se puedan tocar (un
   *  cambio se perdería o, viniendo de otro proyecto, se guardaría en este). */
  function abierto(si) {
    const cuerpo = $('editar-cuerpo');
    cuerpo.inert = !si;
    cuerpo.closest('.vista').querySelector('.panel-edicion').inert = !si;
    cuerpo.dataset.listo = si ? 'si' : 'no';
  }

  async function abrir() {
    const gen = ++generacion;
    const nuevo = parametroVista();
    $('editar-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('editar-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    abierto(false);
    delete $('editar-cuerpo').closest('.vista').dataset.sinResultado;
    pccPosible = null;
    baseFallida = null;
    if (nuevo !== id) {
      base = null;
      copias = new Map();
      pila = null;
      aplicado = null;
      aviso = null;
      error = null;
      nPrevias = 0;
      $('editar-previa').removeAttribute('src');
    }
    id = nuevo;
    try {
      ficha = await repo.obtener(id);
    } catch (e) {
      if (gen !== generacion) return;
      ficha = null;
      $('editar-nombre').textContent = t('Proyecto no encontrado');
      sinResultado(e.codigo === 'no-existe' ? t('Ese proyecto ya no existe.') : t('No se pudo abrir: {error}', { error: e.message }), false);
      abierto(true);
      return;
    }
    $('editar-nombre').textContent = ficha.nombre;
    document.title = `${APP} · ${t('editar')} ${ficha.nombre}`;
    const hay = await almacen.existe(`proyectos/${id}/resultado.fit`);
    let guardado = null;
    try { guardado = JSON.parse(await almacen.leerTexto(`proyectos/${id}/edicion.json`)); } catch { /* sin edición */ }
    if (gen !== generacion) return;
    if (!hay) {
      sinResultado(t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás estirarlo.'), true);
      abierto(true);
      return;
    }
    const posible = await comprobarPcc().catch(() => ({ motivo: 'ilegible' }));
    const marca = await almacen.archivo(`proyectos/${id}/resultado.fit`).then((f) => f.lastModified, () => null);
    if (gen !== generacion) return;
    pccPosible = posible;
    if (marca !== marcaResultado) {
      // se volvió a procesar: las copias reducidas son de otro resultado
      base = null;
      copias = new Map();
      marcaResultado = marca;
    }
    $('editar-vacio').hidden = true;
    $('editar-cuerpo').hidden = false;
    recuperar(guardado);
    // la pila sigue si se vuelve al mismo proyecto con los mismos ajustes
    if (!pila || JSON.stringify(pila.actual) !== JSON.stringify(instantanea())) pila = new PilaAjustes(instantanea());
    for (const k of Object.keys(PASOS)) construirControles(k);
    pintar();
    abierto(true);
    await preparar(gen);
  }

  alCambiar(() => {
    if (!visible()) return;
    pintar();
    // el motor quedó libre (o acaba de arrancar): lo que estaba esperando
    if (!ocupadoPor() && id && $('editar-cuerpo').hidden === false) {
      if (!baseLista()) preparar(generacion);
      else if (pendiente && !calculando) previa();
    }
  });
  alAbrir('editar', abrir);
  if (vistaActual() === 'editar') abrir();
}

