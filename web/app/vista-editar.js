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
import { Proyectos } from './proyectos.js';
import { alAbrir, parametroVista, vistaActual } from './vistas.js';
import { PASOS, pasoPorDefecto, comandosEdicion, ajustarGht, resumirEdicion, puntosCurva, splineCurva, aValor, aPosicion } from './edicion.js';
import { motorActual, ocupar, soltar, ocupadoPor, alCambiar } from './motor-compartido.js';
import { nombreDescarga } from './vista-procesar.js';
import { pintarFallo } from './errores.js';
import { t } from './idioma.js';

const LADO_PREVIA = 1024;   // lado mayor de la copia para la vista previa
const MAX_VISTA = 4096;     // lado mayor de vista.jpg (como el procesado, E8/E9)
const RETARDO = 250;        // ms sin mover el deslizador antes de calcular la vista previa

export function iniciarEditar(almacen) {
  const $ = (x) => document.getElementById(x);
  const repo = new Proyectos(almacen);
  let id = null;
  let ficha = null;
  let generacion = 0;
  let valores = null;        // {fondo: {no, auto, poli}, estirado: {auto, asinh, ght}, color: {si}, curvas: {si}}
  let metodos = null;        // {fondo: 'no', estirado: 'auto', color: 'si', curvas: 'si'}
  let base = null;           // {id, dim: [w, h], previa: [w, h]} de la copia reducida lista
  let calculando = false;
  let pendiente = false;     // hay un cambio que la vista previa en pantalla aún no refleja
  let temporizador = null;
  let urlPrevia = null;
  let aplicando = false;
  let nPrevias = 0;          // vistas previas calculadas (para las pruebas: el retardo agrupa)
  let nAplicados = 0;        // veces que se aplicó al resultado (para las pruebas)
  let error = null;          // {titulo, detalle}
  let aplicado = null;       // texto del último «Aplicar» en esta visita

  const carpeta = () => `/opfs/proyectos/${id}`;
  const paso = (k) => ({ metodo: metodos[k], ...valores[k][metodos[k]] });
  const edicion = () => Object.fromEntries(Object.keys(PASOS).map((k) => [k, paso(k)]));
  // ids: los del estirado son los de E10 (editar-metodo, editar-controles, editar-<param>…)
  const prefijo = (k) => (k === 'estirado' ? 'editar' : `editar-${k}`);
  const catalogo = (k) => PASOS[k].metodos[metodos[k]];
  const dueño = { nombre: '', registro: () => {}, progreso: () => {} };
  const visible = () => vistaActual() === 'editar';

  // ── pintar ────────────────────────────────────────────────────────────────
  function formato(p, v) {
    const dec = p.paso >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(p.paso)));
    return `${v.toFixed(dec).replace('.', ',')}${p.unidad ? ` ${p.unidad}` : ''}`;
  }

  const NOMBRES = { humano: t('Luminancia'), par: t('Luminancia par'), independiente: t('Por canal'),
    todos: 'RGB', luminancia: t('Luminancia'), saturacion: t('Saturación') };

  function construirControles(paso) {
    const m = catalogo(paso);
    const pre = prefijo(paso);
    const filas = [];
    for (const [k, p] of Object.entries(m.parametros)) {
      const entrada = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1000, step: 1, id: `${pre}-${k}` });
      entrada.dataset.param = k;
      const salida = Object.assign(document.createElement('output'), { htmlFor: entrada.id });
      const etiqueta = Object.assign(document.createElement('label'), { htmlFor: entrada.id, textContent: p.etiqueta });
      const fila = document.createElement('div');
      fila.className = 'deslizador';
      fila.append(etiqueta, salida, entrada);
      filas.push(fila);
    }
    for (const [k, o] of Object.entries(m.opciones)) {
      const fila = document.createElement('div');
      fila.className = 'opcion-edicion';
      if (o.valores) {
        fila.append(Object.assign(document.createElement('span'), { className: 'nota etiqueta', textContent: o.etiqueta }));
        const grupo = Object.assign(document.createElement('div'), { className: 'elegir-tipo tres' });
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
    }
    if (!m.parametros || !Object.keys(m.parametros).length) {
      filas.push(Object.assign(document.createElement('p'), { className: 'nota', textContent: t('El fondo se deja como está.') }));
    }
    $(`${pre}-controles`).replaceChildren(...filas);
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

  function pintar() {
    let comandos = '';
    try { comandos = comandosEdicion(edicion()).join('\n'); } catch (e) { comandos = e.message; }
    $('editar-comandos').textContent = comandos;
    const motor = motorActual();
    const otro = ocupadoPor();
    let motivo = null;
    if (!motor) motivo = t('Esperando a que arranque el motor de Siril…');
    else if (motor.almacenamiento !== 'opfs') motivo = t('Editar necesita el disco del navegador (OPFS), y este navegador no lo permite (¿navegación privada?).');
    else if (otro && otro !== dueño) motivo = t('El motor está ocupado: {quien}. Espera a que termine.', { quien: otro.nombre });
    $('editar-ocupado').hidden = !motivo;
    $('editar-ocupado').textContent = motivo ?? '';
    const listo = Boolean(base && base.id === id);
    $('editar-aplicar').disabled = !listo || aplicando || Boolean(motivo);
    $('editar-aplicar').textContent = aplicando ? t('Aplicando…') : t('Aplicar al resultado');
    $('editar-calculando').hidden = !(calculando || (pendiente && listo)) && listo;
    $('editar-calculando').textContent = listo ? t('Calculando…') : t('Preparando la vista previa…');
    $('editar-estado').textContent = !listo ? '' : base.previa[0] < base.dim[0]
      ? t('Vista previa reducida a {a}×{b}; «Aplicar» trabaja con el resultado entero ({ancho}×{alto}).',
        { a: base.previa[0], b: base.previa[1], ancho: base.dim[0], alto: base.dim[1] })
      : t('Vista previa a tamaño real ({ancho}×{alto}).', { ancho: base.dim[0], alto: base.dim[1] });
    $('editar-error').hidden = !error;
    if (error) {
      pintarFallo('editar', error, { almacenamiento: motorActual()?.almacenamiento });
    }
    $('editar-resultado').hidden = !aplicado;
    $('editar-resultado').textContent = aplicado ?? '';
    $('editar-resultado').dataset.aplicados = String(nAplicados);
    $('editar-bajar').hidden = !aplicado;
    $('editar-ver').hidden = !aplicado;
    $('editar-ver').href = `#/visor/${encodeURIComponent(id ?? '')}`;
    $('editar-exportar').hidden = !aplicado;
    $('editar-exportar').href = `#/exportar/${encodeURIComponent(id ?? '')}`;
    $('editar-previa').dataset.previas = String(nPrevias);
    $('editar-previa').dataset.listo = listo && !calculando && !pendiente ? 'si' : 'no';
    if (valores) {
      for (const k of Object.keys(PASOS)) pintarControles(k);
      pintarCurva();
    }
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
  const dimensiones = (r) => {
    const m = r.registro.map((e) => /(\d+)x(\d+) pixels/.exec(e.texto)).find(Boolean);
    return m ? [Number(m[1]), Number(m[2])] : null;
  };

  /** Con el motor ocupado por esta pantalla, ejecuta fn(motor). Sin motor libre, no hace nada. */
  async function conMotor(fn) {
    const motor = motorActual();
    if (!motor || motor.almacenamiento !== 'opfs') return false;
    dueño.nombre = t('editando «{nombre}»', { nombre: ficha?.nombre ?? '' });
    if (!ocupar(dueño)) return false;
    try {
      await fn(motor);
      return true;
    } finally {
      soltar(dueño);
    }
  }

  async function preparar(gen) {
    if (base?.id === id) return;
    const ok = await conMotor(async (motor) => {
      await ejecutar(motor, `cd ${carpeta()}`);
      const dim = dimensiones(await ejecutar(motor, 'load resultado'));
      let previa = dim;
      if (dim && Math.max(...dim) > LADO_PREVIA) {
        await ejecutar(motor, `resample -maxdim=${LADO_PREVIA}`);
        const f = LADO_PREVIA / Math.max(...dim);
        previa = dim.map((x) => Math.max(1, Math.round(x * f)));
      }
      await ejecutar(motor, 'save edicion-base');
      await ejecutar(motor, 'close');
      if (gen === generacion) base = { id, dim: dim ?? [0, 0], previa: previa ?? [0, 0] };
    }).catch((e) => { error = { titulo: t('No se pudo preparar la vista previa: {error}.', { error: e.message }), detalle: e.detalle ?? '' }; return true; });
    if (gen !== generacion) return;
    if (ok && base?.id === id) previa();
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
    if (calculando || base?.id !== id) return;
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
        await ejecutar(motor, 'load edicion-base');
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
    let comandos;
    try { comandos = comandosEdicion(edicion()); } catch (e) { error = { titulo: e.message, detalle: '' }; pintar(); return; }
    aplicando = true;
    error = null;
    pintar();
    const e = edicion();
    try {
      await conMotor(async (motor) => {
        await ejecutar(motor, `cd ${carpeta()}`);
        const dim = dimensiones(await ejecutar(motor, 'load resultado'));
        for (const c of comandos) await ejecutar(motor, c);
        await ejecutar(motor, 'save editado');
        if (dim && Math.max(...dim) > MAX_VISTA) await ejecutar(motor, `resample -maxdim=${MAX_VISTA}`);
        await ejecutar(motor, 'savejpg vista 90');
        await ejecutar(motor, 'close');
      });
      await guardar({ aplicado: { ...e, comandos } });
      aplicado = t('Aplicado al resultado: {pasos}. Guardado como editado.fit; el visor ya lo muestra.', { pasos: resumirEdicion(e).largo });
      nAplicados++;
    } catch (x) {
      error = { titulo: t('No se pudo aplicar: {error}.', { error: x.message }), detalle: x.detalle ?? '' };
    } finally {
      aplicando = false;
      pintar();
    }
  }

  async function guardar(extra = {}) {
    if (!id) return;
    let previo = {};
    try { previo = JSON.parse(await almacen.leerTexto(`proyectos/${id}/edicion.json`)); } catch { /* nuevo */ }
    delete previo.metodo;   // versión 1 (E10)
    const datos = { ...previo, version: 2, metodos, valores, ...extra };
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

  // ── eventos ───────────────────────────────────────────────────────────────
  // Un solo juego de escuchas para los cuatro pasos: cada tarjeta lleva data-paso.
  const vista = document.querySelector('.vista[data-vista="editar"]');
  const pasoDe = (el) => el.closest('[data-paso]')?.dataset.paso;
  const cambiar = (ev, ya) => {
    const el = ev.target;
    const k = pasoDe(el);
    if (!k || !valores) return;
    const m = metodos[k];
    if (el.dataset.param) {
      const p = catalogo(k).parametros[el.dataset.param];
      let v = { ...valores[k][m], [el.dataset.param]: aValor(p, Number(el.value)) };
      if (k === 'estirado' && m === 'ght') v = ajustarGht(v, el.dataset.param);
      valores[k][m] = v;
    } else if (el.dataset.opcion && el.type === 'checkbox') {
      valores[k][m] = { ...valores[k][m], [el.dataset.opcion]: el.checked };
    } else return;
    if (ya) guardar();
    if (k === 'curvas') pintarCurva();
    pedirPrevia(ya);
  };
  // mientras se arrastra: vista previa cuando se deja de mover; al soltar: enseguida
  vista.addEventListener('input', (ev) => cambiar(ev, false));
  vista.addEventListener('change', (ev) => cambiar(ev, true));
  vista.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    const k = b && pasoDe(b);
    if (!k || !valores) return;
    if (b.dataset.rol === 'metodo') {
      if (b.dataset.valor === metodos[k]) return;
      metodos[k] = b.dataset.valor;
      construirControles(k);
    } else if (b.dataset.opcion) {
      valores[k][metodos[k]] = { ...valores[k][metodos[k]], [b.dataset.opcion]: b.dataset.valor };
    } else if (b.dataset.rol === 'restablecer') {
      const v = pasoPorDefecto(k, metodos[k]);
      delete v.metodo;
      valores[k][metodos[k]] = v;
    } else return;
    guardar();
    pedirPrevia(true);
  });
  $('editar-aplicar').addEventListener('click', aplicar);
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
  }

  function sinResultado(texto, conEnlace) {
    // sin resultado no hay nada que editar: fuera las tarjetas de fondo, estirado, color… (E15)
    $('editar-cuerpo').closest('.vista').dataset.sinResultado = 'si';
    $('editar-vacio').hidden = false;
    $('editar-vacio-texto').textContent = texto;
    $('editar-ir-procesar').hidden = !conEnlace;
    $('editar-cuerpo').hidden = true;
  }

  async function abrir() {
    const gen = ++generacion;
    const nuevo = parametroVista();
    $('editar-volver').href = `#/proyecto/${encodeURIComponent(nuevo)}`;
    $('editar-ir-procesar').href = `#/procesar/${encodeURIComponent(nuevo)}`;
    $('editar-cuerpo').dataset.listo = 'no';
    delete $('editar-cuerpo').closest('.vista').dataset.sinResultado;
    if (nuevo !== id) {
      base = null;
      aplicado = null;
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
      $('editar-cuerpo').dataset.listo = 'si';
      return;
    }
    $('editar-nombre').textContent = ficha.nombre;
    document.title = `Siril · ${t('editar')} ${ficha.nombre}`;
    const hay = await almacen.existe(`proyectos/${id}/resultado.fit`);
    let guardado = null;
    try { guardado = JSON.parse(await almacen.leerTexto(`proyectos/${id}/edicion.json`)); } catch { /* sin edición */ }
    if (gen !== generacion) return;
    if (!hay) {
      sinResultado(t('Este proyecto todavía no tiene resultado: procésalo y aquí podrás estirarlo.'), true);
      $('editar-cuerpo').dataset.listo = 'si';
      return;
    }
    $('editar-vacio').hidden = true;
    $('editar-cuerpo').hidden = false;
    recuperar(guardado);
    for (const k of Object.keys(PASOS)) construirControles(k);
    pintar();
    $('editar-cuerpo').dataset.listo = 'si';
    await preparar(gen);
  }

  alCambiar(() => {
    if (!visible()) return;
    pintar();
    // el motor quedó libre (o acaba de arrancar): lo que estaba esperando
    if (!ocupadoPor() && id && $('editar-cuerpo').hidden === false) {
      if (base?.id !== id) preparar(generacion);
      else if (pendiente && !calculando) previa();
    }
  });
  alAbrir('editar', abrir);
  if (vistaActual() === 'editar') abrir();
}

