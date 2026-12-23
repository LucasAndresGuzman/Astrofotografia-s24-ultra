// motor-worker.js — Web Worker (de módulo) que aloja el motor wasm de Siril (bloque W9).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Protocolo con la página (siril.js):
//   página → worker  {id, op, ...}        op: iniciar | ejecutar | escribir | leer | listar |
//                                              borrar | memoria | limitar | espacio | cancelar
//   worker → página  {id, ok, resultado}  o  {id, ok:false, error}
//                    {evento}             registro, progreso, comando (ver siril_puente.h)
// El motor corre en un hilo propio dentro del módulo (siril_puente.c); este worker solo
// recoge sus eventos cada 50 ms, así nunca se bloquea.

let M = null;           // módulo de Emscripten
let api = null;
let raiz = '/trabajo';  // carpeta de trabajo de Siril
let almacenamiento = 'memoria';
const esperando = new Map();  // id de comando del motor → {id de petición, registro[]}
let listo = null;             // resolve de la petición 'iniciar'
let enMarcha = 0;             // id del comando que está ejecutando el motor
let caido = null;             // por qué se detuvo el motor (abort de wasm), o null (E15)

function responder(id, resultado) { postMessage({ id, ok: true, resultado }); }
function fallar(id, e) { postMessage({ id, ok: false, error: String(e?.message ?? e) }); }

// el wasm abortó (sin memoria, aserción…): nada de lo pendiente va a terminar ya. Se rechaza
// todo para que la página no espere para siempre, y se avisa (E15).
function detener(razon) {
  if (caido) return;
  caido = `el motor se detuvo (${razon})`;
  for (const c of esperando.values()) fallar(c.peticion, new Error(caido));
  esperando.clear();
  postMessage({ evento: { tipo: 'caido', texto: caido } });
}

function ruta(r) {
  // rutas relativas: dentro de la carpeta de trabajo
  return r.startsWith('/') ? r : `${raiz}/${r}`;
}

function recoger() {
  const p = api.eventos();
  if (!p) return;
  const texto = M.UTF8ToString(p);
  api.liberar(p);
  for (const linea of texto.split('\n')) {
    if (!linea) continue;
    let e;
    try {
      e = JSON.parse(linea);
    } catch {
      // una línea rota no debe llevarse por delante el resto del lote (W11)
      postMessage({ evento: { tipo: 'salida', texto: `evento no válido: ${linea}`, error: true } });
      continue;
    }
    if (e.tipo === 'listo') {
      if (listo) { listo({ version: e.version, carpeta: raiz, almacenamiento }); listo = null; }
      continue;
    }
    if (e.tipo === 'registro') esperando.get(enMarcha)?.registro.push(e);
    if (e.tipo === 'comando' && e.estado === 'inicio') enMarcha = e.id;
    if (e.tipo === 'comando' && e.estado !== 'inicio') {
      const c = esperando.get(e.id);
      if (c) {
        esperando.delete(e.id);
        responder(c.peticion, { estado: e.estado, ms: e.ms ?? 0, registro: c.registro });
      }
    }
    postMessage({ evento: e });
  }
}

async function iniciar(msg) {
  const { default: crearMotorSiril } = await import(msg.urlMotor ?? './siril-motor.js');
  M = await crearMotorSiril({
    // Emscripten a veces pasa varios argumentos (p. ej. "unexpected error:", la excepción y su
    // pila desde el backend de OPFS): se juntan todos
    print: (...a) => postMessage({ evento: { tipo: 'salida', texto: a.map(String).join(' ') } }),
    printErr: (...a) => postMessage({ evento: { tipo: 'salida', texto: a.map(String).join(' '), error: true } }),
    onAbort: (razon) => detener(String(razon ?? 'abort')),
  });
  api = {
    iniciar: M.cwrap('siril_puente_iniciar', 'number', ['string']),
    enviar: M.cwrap('siril_puente_enviar', 'number', ['string']),
    eventos: M.cwrap('siril_puente_eventos', 'number', []),
    liberar: M.cwrap('siril_puente_liberar', null, ['number']),
    ocupado: M.cwrap('siril_puente_ocupado', 'number', []),
    cancelar: M.cwrap('siril_puente_cancelar', null, []),
    memoria: M.cwrap('siril_puente_memoria', 'number', []),
    // motores de antes de E14 no la tienen
    limitar: M._siril_puente_limitar_memoria ? M.cwrap('siril_puente_limitar_memoria', 'number', ['number']) : null,
    espacio: M._siril_puente_espacio_libre ? M.cwrap('siril_puente_espacio_libre', 'number', ['number']) : null,
    opfs: M._siril_puente_montar_opfs ? M.cwrap('siril_puente_montar_opfs', 'number', ['string']) : null,
  };
  if (msg.almacenamiento === 'opfs') {
    if (!api.opfs) throw new Error('este motor no se compiló con OPFS');
    if (api.opfs('/opfs') !== 0) throw new Error('no se pudo montar OPFS en /opfs');
    raiz = '/opfs/' + (msg.carpeta ?? 'trabajo');
    almacenamiento = 'opfs';
  } else {
    raiz = msg.carpeta ? ruta(msg.carpeta) : '/trabajo';
  }
  M.FS.mkdirTree(raiz);
  const r = new Promise((res) => { listo = res; });
  if (api.iniciar(raiz) !== 0) throw new Error('siril_puente_iniciar falló');
  setInterval(recoger, 50);
  return r;
}

const esCarpeta = (modo) => (modo & 0o170000) === 0o040000;  // WasmFS no tiene FS.isDir

function listar(r) {
  const dir = ruta(r ?? '.');
  return M.FS.readdir(dir).filter((n) => n !== '.' && n !== '..').map((nombre) => {
    const st = M.FS.stat(`${dir}/${nombre}`);
    return { nombre, tam: st.size, carpeta: esCarpeta(st.mode) };
  });
}

function borrar(r) {
  const p = ruta(r);
  const st = M.FS.stat(p);
  if (esCarpeta(st.mode)) {
    for (const n of M.FS.readdir(p)) if (n !== '.' && n !== '..') borrar(`${p}/${n}`);
    M.FS.rmdir(p);
  } else M.FS.unlink(p);
}

onmessage = async ({ data: msg }) => {
  const { id, op } = msg;
  try {
    if (op !== 'iniciar' && !api) throw new Error('el motor no está iniciado');
    if (caido) throw new Error(caido);
    switch (op) {
      case 'iniciar':
        responder(id, await iniciar(msg));
        break;
      case 'ejecutar': {
        const n = api.enviar(msg.linea);
        if (n < 0) throw new Error('el motor no aceptó el comando');
        esperando.set(n, { peticion: id, registro: [] });
        break;  // se responde al llegar su evento 'comando' ok/error/cancelado
      }
      case 'escribir': {
        const p = ruta(msg.ruta);
        M.FS.mkdirTree(p.substring(0, p.lastIndexOf('/')) || '/');
        // no con FS.writeFile: el de WasmFS escribe a continuación de lo que hubiera y, en OPFS, deja
        // el archivo abierto (después no se puede borrar ni sustituir, y unlink ni avisa) (H3b)
        const datos = new Uint8Array(msg.datos);
        const f = M.FS.open(p, 'w');
        try {
          for (let n = 0; n < datos.length;) n += M.FS.write(f, datos, n, datos.length - n);
        } finally { M.FS.close(f); }
        responder(id, p);
        break;
      }
      case 'leer': {
        const datos = M.FS.readFile(ruta(msg.ruta));
        postMessage({ id, ok: true, resultado: datos }, [datos.buffer]);
        break;
      }
      case 'listar':
        responder(id, listar(msg.ruta));
        break;
      case 'borrar':
        borrar(msg.ruta);
        responder(id, true);
        break;
      case 'memoria': {
        const p = api.memoria();
        const m = JSON.parse(M.UTF8ToString(p));
        api.liberar(p);
        responder(id, m);
        break;
      }
      case 'limitar':
        if (!api.limitar) throw new Error('este motor no se puede limitar (es anterior a E14)');
        api.limitar(Math.max(0, Math.round(msg.mb)));
        responder(id, true);
        break;
      case 'espacio':
        if (api.espacio) api.espacio(Math.round(msg.mb));
        responder(id, Boolean(api.espacio));
        break;
      case 'cancelar':
        api.cancelar();
        responder(id, true);
        break;
      default:
        throw new Error(`operación desconocida: ${op}`);
    }
  } catch (e) {
    fallar(id, e);
  }
};
