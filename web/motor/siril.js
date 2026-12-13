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
   * @param {string} [op.carpeta] carpeta de trabajo (en OPFS, dentro de /opfs)
   * @param {string|URL} [op.urlWorker] motor-worker.js
   * @param {string|URL} [op.urlMotor] siril-motor.js (relativa al worker)
   */
  static async crear(op = {}) {
    const m = new MotorSiril(op.urlWorker ?? new URL('./motor-worker.js', import.meta.url));
    const info = await m.#pedir({ op: 'iniciar', almacenamiento: op.almacenamiento ?? 'memoria',
                                  carpeta: op.carpeta, urlMotor: op.urlMotor && String(op.urlMotor) });
    m.version = info.version;
    m.carpeta = info.carpeta;
    m.almacenamiento = info.almacenamiento;
    return m;
  }

  /** @type {(e:{texto:string,color?:string})=>void} */ alRegistro = null;
  /** @type {(e:{fraccion:number,texto?:string})=>void} */ alProgreso = null;
  /** @type {(e:{id:number,linea:string,estado:string,ms?:number})=>void} */ alComando = null;
  /** @type {(e:{texto:string,error?:boolean})=>void} */ alSalida = null;

  #worker;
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
    };
  }

  #evento(e) {
    const f = { registro: this.alRegistro, progreso: this.alProgreso,
                comando: this.alComando, salida: this.alSalida }[e.tipo];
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
   * Memoria del motor en bytes: {reservada (máximo usado en wasm), en_uso, maxima,
   * disponible (lo que Siril cree que puede usar), hilos}.
   * @returns {Promise<{reservada?:number,en_uso?:number,maxima?:number,disponible:number,hilos:number}>}
   */
  memoria() { return this.#pedir({ op: 'memoria' }); }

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
  cerrar() { this.#worker.terminate(); }
}
