// servidor-web.mjs — servidor estático local para probar la versión web (etapa W).
// SPDX-License-Identifier: GPL-3.0-or-later
//
//   node tools/servidor-web.mjs [--puerto 8090] [--subidas CARPETA] [--sin-aislamiento] PREFIJO=CARPETA[:CARPETA…] …
//
// Sirve cada PREFIJO desde sus carpetas (la primera que tenga el archivo), con las cabeceras
// COOP/COEP que el navegador exige para SharedArrayBuffer (los hilos de wasm). Una carpeta
// devuelve su index.html o, si no tiene, la lista de archivos en JSON. Con --subidas,
// PUT /subida/NOMBRE guarda el cuerpo en CARPETA/NOMBRE (así devuelven las pruebas sus
// resultados).
// --sin-aislamiento: sin COOP/COEP/CORP, como GitHub Pages (W12: el aislamiento lo pone el
// service worker de la página).
// Escribe "escuchando en http://…" cuando está listo.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
let puerto = 8090, subidas = null, aislamiento = true;
const montajes = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--puerto') puerto = Number(args[++i]);
  else if (args[i] === '--subidas') subidas = path.resolve(args[++i]);
  else if (args[i] === '--sin-aislamiento') aislamiento = false;
  else {
    const [prefijo, dirs] = args[i].split('=');
    montajes.push({ prefijo, dirs: dirs.split(':').map((d) => path.resolve(d)) });
  }
}
montajes.sort((a, b) => b.prefijo.length - a.prefijo.length);

const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ssf': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

function cabeceras(extra = {}) {
  const coi = aislamiento ? { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
                              'Cross-Origin-Resource-Policy': 'same-origin' } : {};
  return { ...coi, 'Cache-Control': 'no-store', ...extra };
}

function buscar(url) {
  for (const m of montajes) {
    if (!url.startsWith(m.prefijo)) continue;
    const resto = decodeURIComponent(url.slice(m.prefijo.length));
    for (const d of m.dirs) {
      const p = path.join(d, resto);
      if (!p.startsWith(d)) return null;  // nada de ".."
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'PUT' && subidas && url.startsWith('/subida/')) {
    const nombre = path.basename(decodeURIComponent(url.slice(8)));
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      fs.mkdirSync(subidas, { recursive: true });
      fs.writeFileSync(path.join(subidas, nombre), Buffer.concat(partes));
      res.writeHead(204, cabeceras()).end();
    });
    return;
  }
  let p = buscar(url);
  if (!p) return res.writeHead(404, cabeceras()).end('no encontrado');
  if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, 'index.html'))) {
    if (!url.endsWith('/')) return res.writeHead(301, cabeceras({ Location: url + '/' })).end();
    p = path.join(p, 'index.html');
  }
  if (fs.statSync(p).isDirectory()) {
    const lista = fs.readdirSync(p).sort().map((n) => ({ nombre: n, tam: fs.statSync(path.join(p, n)).size }));
    return res.writeHead(200, cabeceras({ 'Content-Type': 'application/json' })).end(JSON.stringify(lista));
  }
  res.writeHead(200, cabeceras({ 'Content-Type': tipos[path.extname(p)] ?? 'application/octet-stream',
                                 'Content-Length': fs.statSync(p).size }));
  fs.createReadStream(p).pipe(res);
}).listen(puerto, '127.0.0.1', () => console.log(`escuchando en http://127.0.0.1:${puerto}`));
