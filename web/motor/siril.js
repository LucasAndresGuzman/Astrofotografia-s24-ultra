// siril.js — API JavaScript del motor de Siril (bloque W9).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// La interfaz HTML (web y app) solo habla con esta clase. En la web, el motor es Siril
// compilado a wasm dentro de un Web Worker (motor-worker.js); en la app Android, la etapa D
// expondrá la misma API sobre el motor nativo.
//
//   const motor = await MotorSiril.crear({ almacenamiento: 'opfs' });
//   motor.alRegistro = (e) => …;        // {texto, color}
//   motor.alProgreso = (e) => …;        // {fraccion (0..1 o -1), texto}
//   await motor.escribir('lights/a.fits', bytes);
//   const r = await motor.ejecutar('cd lights');   // {estado:'ok'|'error'|'cancelado', ms, registro}
//   await motor.script(texto);          // línea a línea; se para en el primer error
//   const bytes = await motor.leer('result.fit');
//
// Las rutas relativas son relativas a la carpeta de trabajo inicial (motor.carpeta), no al
// directorio actual de Siril, que cambia con "cd".

export class MotorSiril {
  /**
   * @param {object} [op]
   * @param {'memoria'|'opfs'} [op.almacenamiento] dónde viven los archivos (por defecto memoria)
   * @param {string} [op.carpeta] carpeta de trabajo (en OPFS, dentro de /opfs). En OPFS y sin
   *   carpeta, cada pestaña usa una carpeta de sesión propia (ver #sesionOpfs).
   * @param {string|URL} [op.urlWorker] motor-worker.js
   * @param {string|URL} [op.urlMotor] siril-motor.js (relativa al worker)
   */
  static async crear(op = {}) {
    const almacenamiento = op.almacenamiento ?? 'memoria';
    let carpeta = op.carpeta, soltar = null;
    if (almacenamiento === 'opfs' && carpeta === undefined) ({ carpeta, soltar } = await MotorSiril.#sesionOpfs());
    const m = new MotorSiril(op.urlWorker ?? new URL('./motor-worker.js', import.meta.url));
    m.#soltar = soltar;
    try {
      const info = await m.#pedir({ op: 'iniciar', almacenamiento, carpeta,
                                    urlMotor: op.urlMotor && String(op.urlMotor) });
      m.version = info.version;
      m.carpeta = info.carpeta;
      m.almacenamiento = info.almacenamiento;
    } catch (e) {
      m.cerrar();
      throw e;
    }
    return m;
  }

  /**
   * Carpeta de sesión en OPFS (W11b). OPFS es del origen, no de la pestaña: dos pestañas con la
   * misma carpeta se pisarían. Cada motor usa "sesion-…" y la marca como suya con un candado
   * (Web Locks) que dura lo que la pestaña. Al arrancar se borran las sesiones cuyo candado está
   * libre: son de pestañas cerradas, y así lo que dejaron no ocupa el disco del móvil.
   */
  static async #sesionOpfs() {
    const raiz = await navigator.storage.getDirectory();
    const viejas = [];
    for await (const [nombre, h] of raiz.entries())
      if (h.kind === 'directory' && nombre.startsWith('sesion-')) viejas.push(nombre);
    for (const nombre of viejas)
      await navigator.locks.request(`siril-${nombre}`, { ifAvailable: true }, async (candado) => {
        if (candado) await raiz.removeEntry(nombre, { recursive: true }).catch(() => {});
      });
    const carpeta = `sesion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let soltar;
    await new Promise((tengo) => navigator.locks.request(`siril-${carpeta}`, () => {
      tengo();
      return new Promise((r) => { soltar = r; });
    }));
    return { carpeta, soltar };
  }

  /** @type {(e:{texto:string,color?:string})=>void} */ alRegistro = null;
  /** @type {(e:{fraccion:number,texto?:string})=>void} */ alProgreso = null;
  /** @type {(e:{id:number,linea:string,estado:string,ms?:number})=>void} */ alComando = null;
  /** @type {(e:{texto:string,error?:boolean})=>void} */ alSalida = null;
  /** El motor se detuvo (abort de wasm o el worker falló): ya no responde (E15). */
  /** @type {(e:{texto:string})=>void} */ alCaido = null;

  #worker;
  #soltar = null;
  #siguiente = 1;
  #pendientes = new Map();

  constructor(urlWorker) {
    this.#worker = new Worker(urlWorker, { type: 'module', name: 'siril-motor' });
    this.#worker.onmessage = ({ data }) => {
      if (data.evento) return this.#evento(data.evento);
      const p = this.#pendientes.get(data.id);
      if (!p) return;
      this.#pendientes.delete(data.id);
      data.ok ? p.resolve(data.resultado) : p.reject(new Error(data.error));
    };
    this.#worker.onerror = (e) => {
      const err = new Error(`error en el worker del motor: ${e.message}`);
      for (const p of this.#pendientes.values()) p.reject(err);
      this.#pendientes.clear();
      this.alCaido?.({ texto: err.message });
    };
  }

  #evento(e) {
    const f = { registro: this.alRegistro, progreso: this.alProgreso,
                comando: this.alComando, salida: this.alSalida, caido: this.alCaido }[e.tipo];
    if (f) f(e);
  }

  #pedir(msg, transferir = []) {
    const id = this.#siguiente++;
    return new Promise((resolve, reject) => {
      this.#pendientes.set(id, { resolve, reject });
      this.#worker.postMessage({ ...msg, id }, transferir);
    });
  }

  /** Ejecuta un comando de script de Siril. Resuelve al terminar (no lanza si falla). */
  ejecutar(linea) { return this.#pedir({ op: 'ejecutar', linea }); }

  /** Ejecuta un script línea a línea; se detiene en el primer comando que no acabe en 'ok'. */
  async script(texto) {
    const hechos = [];
    for (const l of texto.split('\n').map((s) => s.trim())) {
      if (!l || l.startsWith('#')) continue;
      const r = await this.ejecutar(l);
      hechos.push({ linea: l, ...r });
      if (r.estado !== 'ok') return { estado: r.estado, comandos: hechos };
    }
    return { estado: 'ok', comandos: hechos };
  }

  /**
   * Memoria del motor en bytes: {reservada (máximo usado en wasm), en_uso, maxima, limite (el
   * de limitarMemoria; 0 sin límite), disponible (lo que Siril cree que puede usar), hilos}.
   * @returns {Promise<{reservada?:number,en_uso?:number,maxima?:number,limite?:number,disponible:number,hilos:number}>}
   */
  memoria() { return this.#pedir({ op: 'memoria' }); }

  /**
   * Límite de memoria del motor en MB (E14; 0: sin límite). Siril reparte su trabajo (bloques
   * del apilado, hilos) para no pasar de él. Vale desde el siguiente comando.
   */
  limitarMemoria(mb) { return this.#pedir({ op: 'limitar', mb }); }

  /**
   * Espacio libre del disco de los proyectos, en MB (E14; −1: no se sabe). Siril lo mira antes
   * de escribir una secuencia; en wasm no tiene otra forma de saberlo. Con OPFS lo calcula
   * solo con navigator.storage.estimate(). Resuelve a false si el motor no lo admite.
   */
  async espacioLibre(mb) {
    if (mb === undefined) {
      const e = await navigator.storage?.estimate?.().catch(() => null);
      mb = e?.quota ? Math.floor((e.quota - e.usage) / 2 ** 20) : -1;
    }
    return this.#pedir({ op: 'espacio', mb });
  }

  /** Cancela el comando en marcha y los que esperan en la cola. */
  cancelar() { return this.#pedir({ op: 'cancelar' }); }

  /** @param {string} ruta  @param {ArrayBuffer|Uint8Array|Blob} datos */
  async escribir(ruta, datos) {
    if (datos instanceof Blob) datos = await datos.arrayBuffer();
    const buf = datos instanceof ArrayBuffer ? datos : datos.slice().buffer;
    return this.#pedir({ op: 'escribir', ruta, datos: buf }, [buf]);
  }

  /** @returns {Promise<Uint8Array>} */
  leer(ruta) { return this.#pedir({ op: 'leer', ruta }); }

  /** @returns {Promise<{nombre:string,tam:number,carpeta:boolean}[]>} */
  listar(ruta = '.') { return this.#pedir({ op: 'listar', ruta }); }

  borrar(ruta) { return this.#pedir({ op: 'borrar', ruta }); }

  /** Termina el worker (y el motor con él). */
  /** Termina el motor. En una sesión de OPFS suelta su candado: el siguiente arranque la borra. */
  cerrar() {
    this.#worker.terminate();
    this.#soltar?.();
    this.#soltar = null;
  }
}
