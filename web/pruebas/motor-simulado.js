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
//   cancelarTarde()      la próxima cancelación llega cuando el comando ya acababa: responde ok
//   fallarEn(/patrón/[, líneas])  el próximo comando que coincida falla con un registro de
//                        error (por defecto, el de pocas estrellas; o las líneas dadas, E15)
//   nubes([3, …])        esas tomas de luz no se podrán alinear, en todos los procesados (E18b)
//   caer(razón)          el motor se detiene como un abort de wasm: avisa con alCaido y ya no
//                        responde (E15)
// Antes de cargar la página (sessionStorage, E15): 'simulado-no-arranca' = mensaje hace que
// crear() falle; 'simulado-sin-opfs' quita el OPFS al navegador (como la navegación privada).
//   lineas               todos los comandos recibidos, en orden (E8)
//   limites              cada límite de memoria que le pone la página, en MB (E14)
// Lleva la carpeta actual (cd) y guarda lo que «escribe» Siril con su ruta absoluta; al
// convertir cuenta las tomas que haya de verdad en el OPFS de la página (proyectos, E8).
// resultado.fit y vista.jpg se escriben también en el OPFS de verdad (visor, E9), igual que lo
// que se guarda con save (edición, E10). El último estirado (y las curvas, E11) cambia el brillo de los JPEG.
(() => {
  const control = { pausa: null, fallo: null, lineasFallo: null, esperando: null, cancelado: false, caido: null, nubes: [] };
  let limite = 0;   // límite de memoria del motor en MB (E14; 0: sin límite)
  let instancia = null;
  const sinOpfs = sessionStorage.getItem('simulado-sin-opfs') === '1';
  if (sinOpfs) {
    StorageManager.prototype.getDirectory = () => Promise.reject(new DOMException('The operation is insecure.', 'SecurityError'));
  }
  globalThis.SirilSimulado = {
    lineas: [],
    limites: [],          // cada limitarMemoria (E14)
    pausarEn(re) { return new Promise((llegar) => { control.pausa = { re, llegar }; }); },
    cancelarTarde() { control.tarde = true; },
    reanudar() { const r = control.esperando; control.esperando = null; r?.(); },
    fallarEn(re, lineas = null) { control.fallo = re; control.lineasFallo = lineas; },
    nubes(tomas) { control.nubes = tomas; },
    caer(razon) {
      control.caido = `el motor se detuvo (${razon})`;
      instancia?.alCaido?.({ texto: control.caido });
    },
  };

  // ruta absoluta normalizada (sin «.» ni «..»)
  function unir(base, r) {
    const partes = [];
    for (const x of (r.startsWith('/') ? r : `${base}/${r}`).split('/')) {
      if (x === '..') partes.pop();
      else if (x && x !== '.') partes.push(x);
    }
    return `/${partes.join('/')}`;
  }

  // archivos de una carpeta del OPFS de la página (/opfs/… es la raíz del OPFS, como en wasm)
  async function nombresOpfs(ruta) {
    if (!ruta.startsWith('/opfs/')) return [];
    try {
      let d = await navigator.storage.getDirectory();
      for (const x of ruta.slice(6).split('/').filter(Boolean)) d = await d.getDirectoryHandle(x);
      const n = [];
      for await (const [x, h] of d.entries()) if (h.kind === 'file') n.push(x);
      return n.sort();
    } catch {
      return [];
    }
  }

  // lo que Siril deja en /opfs/… va también al OPFS de verdad (como en wasm): el visor (E9)
  // lee el resultado del proyecto desde ahí
  async function carpetaOpfs(partes, crear) {
    let d = await navigator.storage.getDirectory();
    for (const x of partes) d = await d.getDirectoryHandle(x, { create: crear });
    return d;
  }
  async function escribirOpfs(ruta, datos) {
    if (!ruta.startsWith('/opfs/')) return;
    const partes = ruta.slice(6).split('/');
    const nombre = partes.pop();
    const w = await (await (await carpetaOpfs(partes, true)).getFileHandle(nombre, { create: true })).createWritable();
    await w.write(datos);
    await w.close();
  }
  async function borrarOpfs(ruta) {
    if (!ruta.startsWith('/opfs/')) return;
    const partes = ruta.slice(6).split('/');
    const nombre = partes.pop();
    try {
      await (await carpetaOpfs(partes, false)).removeEntry(nombre, { recursive: true });
    } catch { /* no estaba */ }
  }
  // cabecera FITS de un resultado de 32 bits de ancho×alto (sin datos: basta para el visor)
  function fitsDePrueba(ancho, alto) {
    const t = [['SIMPLE', 'T'], ['BITPIX', '-32'], ['NAXIS', '2'], ['NAXIS1', String(ancho)], ['NAXIS2', String(alto)]]
      .map(([k, v]) => `${k.padEnd(8)}= ${v.padStart(20)}`.padEnd(80)).join('') + 'END'.padEnd(80);
    return new TextEncoder().encode(t.padEnd(2880));
  }

  // imagen "apilada" de prueba: cielo con estrellas y una nebulosa, siempre la misma
  // brillo: lo cambia el último estirado (E10), para que la vista previa de la edición se mueva
  async function jpegDePrueba(ancho = 1200, alto = 800, brillo = 1) {
    const c = new OffscreenCanvas(ancho, alto);
    const g = c.getContext('2d');
    g.fillStyle = '#05070c';
    g.fillRect(0, 0, ancho, alto);
    const neb = g.createRadialGradient(ancho * .55, alto * .45, 10, ancho * .55, alto * .45, alto * .45);
    neb.addColorStop(0, `rgba(255,120,150,${Math.min(1, .55 * brillo)})`);
    neb.addColorStop(.5, `rgba(90,110,220,${Math.min(1, .25 * brillo)})`);
    neb.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = neb;
    g.fillRect(0, 0, ancho, alto);
    let s = 42;  // generador congruencial: mismas estrellas siempre
    const azar = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 400; i++) {
      const x = azar() * ancho, y = azar() * alto, r = .6 + azar() ** 4 * 3.5;
      const b = Math.min(255, Math.round((150 + azar() * 105) * brillo));
      g.fillStyle = `rgb(${b},${b},${Math.min(255, b + 20)})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .9 })).arrayBuffer());
  }

  class MotorSimulado {
    version = 'siril 1.5.0-simulado';
    tipo = 'simulado (pruebas de la interfaz)';
    almacenamiento = sinOpfs ? 'memoria' : 'opfs';
    carpeta = '/opfs/sesion-simulada';
    alRegistro = null;
    alProgreso = null;
    alSalida = null;
    alCaido = null;
    #archivos = new Map();   // ruta absoluta → datos
    #fotos = 0;
    #hilos = 8;    // del último setcpu: de él sale lo que «tardan» register y stack (H5b)
    #dir = this.carpeta;
    #brillo = 1;   // del último estirado desde el último load (E10)

    static async crear() {
      const no = sessionStorage.getItem('simulado-no-arranca');
      if (no) throw new Error(no);
      instancia = new MotorSimulado();
      return instancia;
    }

    #registro(texto, color) {
      const e = { tipo: 'registro', texto, ...(color ? { color } : {}) };
      this.alRegistro?.(e);
      return e;
    }

    #abs(r) { return unir(this.carpeta, r); }

    #guardarTexto(r, texto) { this.#archivos.set(unir(this.#dir, r), new TextEncoder().encode(texto)); }

    #malas() { return control.nubes.filter((n) => n <= this.#fotos); }

    async ejecutar(linea) {
      if (control.caido) throw new Error(control.caido);
      globalThis.SirilSimulado.lineas.push(linea);
      const reg = [this.#registro(`> ${linea}`, 'green')];
      const [orden, ...args] = linea.split(' ');
      if (orden === 'cd') this.#dir = unir(this.#dir, args[0]);
      if (orden === 'setcpu') this.#hilos = Number(args[0]);
      if (orden === 'convert') {
        const nombres = [...[...this.#archivos.keys()].filter((k) => k.startsWith(`${this.#dir}/`)).map((k) => k.split('/').pop()), ...await nombresOpfs(this.#dir)];
        this.#fotos = nombres.length;
        this.#guardarTexto(`../process/${args[0]}_conversion.txt`, nombres.map((x, i) =>
          `'${this.#dir}/${x}' -> '../process/${args[0]}_${String(i + 1).padStart(5, '0')}.fit'\n`).join(''));
      }
      const fotos = this.#fotos;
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
        for (const t of control.lineasFallo ?? ['Not enough stars detected in reference image (2 found, 10 required).', 'Registration aborted.']) {
          reg.push(this.#registro(t, 'red'));
        }
        control.lineasFallo = null;
        return { estado: 'error', codigo: 1, registro: reg };
      }
      const salida = args.find((a) => a.startsWith('-out='))?.slice(5);
      if (orden === 'convert') reg.push(this.#registro(`Conversion succeeded: ${fotos} images converted.`));
      if (orden === 'calibrate') reg.push(this.#registro(`Calibration succeeded: ${fotos} images calibrated.`));
      if (orden === 'register') {
        const malas = this.#malas(), n = Array.from({ length: this.#fotos }, (_, i) => i + 1);
        reg.push(this.#registro(`Registration finished. Total: ${malas.length} failed, ${this.#fotos - malas.length} registered.`));
        // la secuencia: cuanto más tarde la toma, estrellas un poco peores (E18b)
        this.#guardarTexto(`${args[0]}_.seq`, [...n.map((i) => `I ${i} ${malas.includes(i) ? 0 : 1}`),
          ...n.map((i) => (malas.includes(i) ? 'R0 0 0 0' : `R0 3 ${3 + i / 100} 0.9`))].join('\n'));
      }
      if (orden === 'stack') {
        const parte = Number(args.find((a) => a.startsWith('-filter-wfwhm='))?.slice(14, -1) ?? 100);
        const buenas = this.#fotos - (/^r_/.test(args[0]) ? this.#malas().length : 0);
        reg.push(this.#registro(`Integration of ${Math.floor((parte * (buenas - 1)) / 100) + 1} images on ${buenas} of the sequence:`));
        reg.push(this.#registro(`Stacking result: ${salida}.fit`, 'green'));
        const r = unir(this.#dir, `${salida}.fit`);
        this.#archivos.set(r, fitsDePrueba(1200, 800));
        if (r.endsWith('/resultado.fit')) await escribirOpfs(r, this.#archivos.get(r));
      }
      // nitidez (G4b): lo que escriben makepsf y la deconvolución
      if (orden === 'makepsf') {
        const lineas = args.includes('manual') ? ['Manual PSF generation:', 'PSF Estimation (Manual): processing...', 'PSF Estimation (Manual) succeeded.']
          : ['PSF Estimation (Stars): processing...', '80 stars with a FWHM of 3.69 px, beta 20.00, elongation 1.00', 'PSF Estimation (Stars) succeeded.'];
        for (const t of lineas) reg.push(this.#registro(t));
      }
      if (orden === 'rl' || orden === 'wiener' || orden === 'sb') {
        const iters = args.find((a) => a.startsWith('-iters='))?.slice(7) ?? '10';
        reg.push(this.#registro(orden === 'wiener' ? 'Wiener deconvolution: alpha=0.002'
          : `Multiplicative Richardson-Lucy deconvolution: alpha=1000, iters=${iters}, ${args.includes('-noreg') ? 'No' : 'wavelet'} regularization, stars protected from ringing, independent channels`));
        reg.push(this.#registro('Deconvolution succeeded.'));
      }
      // ruido (G5b): lo que escriben denoise y bgnoise (queda el 31 % del ruido, como Media)
      if (orden === 'load') this.limpia = false;
      if (orden === 'denoise') {
        this.limpia = true;
        const mod = args.find((a) => a.startsWith('-mod='))?.slice(5) ?? '1';
        for (const t of ['NL-Bayes Denoising: processing...', 'Cosmetic correction: enabled, Suppress artefacts: disabled',
          'NL-Bayes auto parametrisation: measured background noise level is 5.778e-03', 'NL-Bayes output: measured background noise level is 8.817e-04',
          `NL-Bayes denoise (mod=${Number(mod).toFixed(3)}, CC enabled)`, 'NL-Bayes Denoising succeeded.']) reg.push(this.#registro(t));
      }
      if (orden === 'bgnoise') {
        const bg = this.limpia ? '118.763 (1.812e-03)' : '378.640 (5.778e-03)';
        for (let c = 0; c < 3; c++) reg.push(this.#registro(`Background noise value (channel: #${c}): ${bg}`));
      }
      // color fotométrico (G3b): lo que escribe pcc de Siril, con factores fijos
      if (orden === 'pcc') {
        for (const t of ['Photometric color calibration using 412 stars.', 'After renormalization, the following coefficients are applied',
          'K0: 1.000', 'K1: 0.812', 'K2: 0.655', 'B0: -1.23400e-03', 'B1: +4.10000e-04', 'B2: +8.20000e-04']) reg.push(this.#registro(t));
      }
      if (orden === 'load') this.#brillo = 1;
      if (orden === 'autostretch') this.#brillo = Number(args.filter((a) => !a.startsWith('-') || /^-\d/.test(a))[1] ?? 0.25) / 0.25;
      if (orden === 'asinh') this.#brillo = 0.6 + 0.2 * Math.log10(Number(args.find((a) => !a.startsWith('-'))));
      if (orden === 'ght') this.#brillo = 0.5 + Number(args.find((a) => a.startsWith('-D=')).slice(3)) / 6;
      // curvas (E11): el punto de los medios tonos aclara u oscurece
      if (orden === 'curves') this.#brillo *= 0.5 + Number(args.find((a) => a.startsWith('0.5,'))?.slice(4) ?? 0.5);
      if (orden === 'save') {
        const r = unir(this.#dir, `${args[0]}.fit`);
        this.#archivos.set(r, fitsDePrueba(1200, 800));
        await escribirOpfs(r, this.#archivos.get(r));
        reg.push(this.#registro(`Saving FITS: file ${args[0]}.fit, 3 layer(s), 1200x800 pixels, 32 bits`));
      }
      if (orden === 'load') reg.push(this.#registro(`Reading FITS: file ${args[0]}.fit, 1 layer(s), 1200x800 pixels`));
      if (orden === 'savejpg') {
        const r = unir(this.#dir, `${args[0]}.jpg`);
        this.#archivos.set(r, await jpegDePrueba(1200, 800, this.#brillo));
        await escribirOpfs(r, this.#archivos.get(r));
      }
      // PNG y TIFF (E12): bytes de relleno del tamaño que tendrían (1200×800, 3 canales); los de
      // exportar se escriben en OPFS, de donde los lee la página para descargarlos
      const relleno = { savepng: [2, 'png'], savetif: [2, 'tif'], savetif8: [1, 'tif'], savetif32: [4, 'tif'] }[orden];
      if (relleno) {
        const r = unir(this.#dir, `${args[0]}.${relleno[1]}`);
        this.#archivos.set(r, new Uint8Array(1200 * 800 * 3 * relleno[0] / (args.includes('-deflate') ? 2 : 1)));
        if (args[0] === 'exportar') await escribirOpfs(r, this.#archivos.get(r));
      }
      this.alProgreso?.({ tipo: 'progreso', fraccion: 1, texto: `${orden}: hecho` });
      // como un móvil con 6 núcleos grandes y 2 pequeños: 6 hilos es lo más rápido
      const ms = { register: 0.3, stack: 0.7 }[orden] * ({ 8: 3650, 7: 3420, 6: 2980, 4: 3890, 2: 6700 }[this.#hilos] ?? 5000) || 1;
      return { estado: 'ok', codigo: 0, ms, registro: reg };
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
      this.#archivos.set(this.#abs(ruta), new Uint8Array(Math.min(b, 16)));
    }

    async leer(ruta) {
      const d = this.#archivos.get(this.#abs(ruta));
      if (!d) throw new Error(`no existe ${ruta}`);
      return d;
    }

    async listar(ruta = '.') {
      const pre = `${this.#abs(ruta)}/`;
      return [...new Set([...this.#archivos.keys()].filter((k) => k.startsWith(pre))
        .map((k) => k.slice(pre.length).split('/')[0]))].sort();
    }

    async borrar(ruta) {
      const r = this.#abs(ruta);
      for (const k of [...this.#archivos.keys()]) if (k === r || k.startsWith(`${r}/`)) this.#archivos.delete(k);
      if (/\/(resultado\.fit|vista\.jpg|exportar\.\w+)$/.test(r)) await borrarOpfs(r);
    }

    async memoria() {
      return { reservada: 256 * 2 ** 20, en_uso: 180 * 2 ** 20, maxima: 4096 * 2 ** 20, limite: limite * 2 ** 20,
        disponible: (limite ? limite - 180 : 3072) * 2 ** 20, hilos: 8 };
    }

    async limitarMemoria(mb) {
      limite = mb;
      SirilSimulado.limites.push(mb);
    }

    async cancelar() {
      if (!control.esperando) return;
      control.cancelado = !control.tarde;
      control.tarde = false;
      globalThis.SirilSimulado.reanudar();
    }
    cerrar() {}
  }

  globalThis.SirilNativo = MotorSimulado;
})();
