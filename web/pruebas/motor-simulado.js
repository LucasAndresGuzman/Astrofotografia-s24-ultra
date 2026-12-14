// motor-simulado.js — motor de Siril falso para probar la interfaz (E1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Script clásico: define globalThis.SirilNativo, el mismo hueco por el que la app Android
// (etapa D) dará el motor nativo (ver web/app/motor.js), con la API de web/motor/siril.js.
// No ejecuta nada: responde a cada comando con un registro creíble, al instante y siempre
// igual, así las capturas de la interfaz (tools/capturas-web.mjs) salen deterministas y sin
// cargar 30 MB de wasm. Se controla desde la prueba con globalThis.SirilSimulado:
//   pausarEn(/patrón/)   el próximo comando que coincida se queda a medias (progreso 42 %)
//                        hasta reanudar(); devuelve una promesa que se cumple al llegar ahí
//   fallarEn(/patrón/)   el próximo comando que coincida falla con un registro de error
(() => {
  const control = { pausa: null, fallo: null, esperando: null, cancelado: false };
  globalThis.SirilSimulado = {
    pausarEn(re) { return new Promise((llegar) => { control.pausa = { re, llegar }; }); },
    reanudar() { const r = control.esperando; control.esperando = null; r?.(); },
    fallarEn(re) { control.fallo = re; },
  };

  // imagen "apilada" de prueba: cielo con estrellas y una nebulosa, siempre la misma
  async function jpegDePrueba(ancho = 1200, alto = 800) {
    const c = new OffscreenCanvas(ancho, alto);
    const g = c.getContext('2d');
    g.fillStyle = '#05070c';
    g.fillRect(0, 0, ancho, alto);
    const neb = g.createRadialGradient(ancho * .55, alto * .45, 10, ancho * .55, alto * .45, alto * .45);
    neb.addColorStop(0, 'rgba(255,120,150,.55)');
    neb.addColorStop(.5, 'rgba(90,110,220,.25)');
    neb.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = neb;
    g.fillRect(0, 0, ancho, alto);
    let s = 42;  // generador congruencial: mismas estrellas siempre
    const azar = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 400; i++) {
      const x = azar() * ancho, y = azar() * alto, r = .6 + azar() ** 4 * 3.5;
      const b = Math.round(150 + azar() * 105);
      g.fillStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer());
  }

  class MotorSimulado {
    version = 'siril 1.5.0-simulado';
    tipo = 'simulado (pruebas de la interfaz)';
    almacenamiento = 'opfs';
    carpeta = '/opfs/sesion-simulada';
    alRegistro = null;
    alProgreso = null;
    alSalida = null;
    #archivos = new Map();
    #fotos = 0;

    static async crear() { return new MotorSimulado(); }

    #registro(texto, color) {
      const e = { tipo: 'registro', texto, ...(color ? { color } : {}) };
      this.alRegistro?.(e);
      return e;
    }

    async ejecutar(linea) {
      const reg = [this.#registro(`> ${linea}`, 'green')];
      const fotos = [...this.#archivos.keys()].filter((r) => r.startsWith('lights/')).length || this.#fotos;
      if (control.pausa?.re.test(linea)) {
        const { llegar } = control.pausa;
        control.pausa = null;
        reg.push(this.#registro(`${linea.split(' ')[0]}: procesando ${Math.round(fotos * .42)} de ${fotos} imágenes…`));
        this.alProgreso?.({ tipo: 'progreso', fraccion: .42, texto: `${linea.split(' ')[0]}: imagen ${Math.round(fotos * .42)} de ${fotos}` });
        await new Promise((r) => { control.esperando = r; llegar(); });
        if (control.cancelado) {
          control.cancelado = false;
          reg.push(this.#registro('Cancelado por el usuario.', 'salmon'));
          return { estado: 'cancelado', codigo: -1, registro: reg };
        }
      }
      if (control.fallo?.test(linea)) {
        control.fallo = null;
        reg.push(this.#registro('Not enough stars detected in reference image (2 found, 10 required).', 'red'));
        reg.push(this.#registro('Registration aborted.', 'red'));
        return { estado: 'error', codigo: 1, registro: reg };
      }
      const orden = linea.split(' ')[0];
      if (orden === 'convert') { this.#fotos = fotos; reg.push(this.#registro(`Conversion succeeded: ${fotos} images converted.`)); }
      if (orden === 'register') reg.push(this.#registro(`Registration finished. Total: 0 failed, ${this.#fotos} registered.`));
      if (orden === 'stack') reg.push(this.#registro('Stacking result: ../result.fit', 'green'));
      if (orden === 'load') reg.push(this.#registro('Reading FITS: file result.fit, 1 layer(s), 1200x800 pixels'));
      if (orden === 'savejpg') this.#archivos.set('vista.jpg', await jpegDePrueba());
      if (orden === 'savepng') this.#archivos.set('resultado-estirado.png', new Uint8Array(64));
      if (orden === 'stack') this.#archivos.set('result.fit', new Uint8Array(2880));
      this.alProgreso?.({ tipo: 'progreso', fraccion: 1, texto: `${orden}: hecho` });
      return { estado: 'ok', codigo: 0, registro: reg };
    }

    async script(texto) {
      let ultimo = { estado: 'ok', codigo: 0, registro: [] };
      for (const l of texto.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#'))) {
        ultimo = await this.ejecutar(l);
        if (ultimo.estado !== 'ok') break;
      }
      return ultimo;
    }

    async escribir(ruta, datos) {
      const b = datos instanceof Blob ? datos.size : datos.byteLength;
      this.#archivos.set(ruta, new Uint8Array(Math.min(b, 16)));
    }

    async leer(ruta) {
      const d = this.#archivos.get(ruta);
      if (!d) throw new Error(`no existe ${ruta}`);
      return d;
    }

    async listar(ruta = '.') {
      const pre = ruta === '.' ? '' : `${ruta.replace(/\/$/, '')}/`;
      return [...new Set([...this.#archivos.keys()].filter((k) => k.startsWith(pre))
        .map((k) => k.slice(pre.length).split('/')[0]))].sort();
    }

    async borrar(ruta) {
      for (const k of [...this.#archivos.keys()]) if (k === ruta || k.startsWith(`${ruta}/`)) this.#archivos.delete(k);
    }

    async memoria() {
      return { reservada: 256 * 2 ** 20, en_uso: 180 * 2 ** 20, maxima: 4096 * 2 ** 20, disponible: 3072 * 2 ** 20, hilos: 8 };
    }

    async cancelar() {
      if (!control.esperando) return;
      control.cancelado = true;
      globalThis.SirilSimulado.reanudar();
    }
    cerrar() {}
  }

  globalThis.SirilNativo = MotorSimulado;
})();
