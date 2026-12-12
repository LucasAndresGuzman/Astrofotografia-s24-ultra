// navegador.mjs — abre una página en Chromium sin interfaz y devuelve su consola (etapa W).
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso: node tools/navegador.mjs URL [texto_final] [segundos]
//   imprime cada mensaje de consola; termina con 0 cuando aparece texto_final (por defecto
//   "FIN OK"), con 1 si aparece "FALLO", un error de página o se agota el tiempo.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url, fin = 'FIN OK', seg = '60'] = process.argv.slice(2);
const navegador = await chromium.launch();
const pagina = await navegador.newPage();
let rc = null;
const terminar = async (c) => { if (rc === null) { rc = c; await navegador.close(); process.exit(c); } };
pagina.on('console', (m) => {
  const t = m.text();
  console.log(t);
  if (t.includes(fin)) terminar(0);
  else if (t.includes('FALLO')) terminar(1);
});
pagina.on('pageerror', (e) => { console.log('ERROR de página: ' + e.message); terminar(1); });
setTimeout(() => { console.log(`FALLO: sin "${fin}" en ${seg} s`); terminar(1); }, Number(seg) * 1000);
console.log(`Chromium ${navegador.version()} → ${url}`);
await pagina.goto(url);
