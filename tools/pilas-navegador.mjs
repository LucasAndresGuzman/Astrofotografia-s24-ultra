// pilas-navegador.mjs — para depurar cuelgues del motor wasm en Chromium (W11).
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso: node tools/pilas-navegador.mjs URL [segundos]
//   Abre la página, espera, pausa cada Worker (el del motor y los hilos de Emscripten) con el
//   protocolo de depuración de Chrome y escribe sus pilas. Para ver nombres de función, motor
//   compilado con DEPURAR=1. Un hilo bloqueado en memory.atomic.wait sin tiempo límite no se
//   deja pausar ("no se pudo pausar"): tools/futex-troceado.sh trocea esas esperas.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [url, seg = '25'] = process.argv.slice(2);
const b = await chromium.launch();
const ctx = await b.newContext();
const page = await ctx.newPage();
page.on('console', (m) => console.log(m.text()));
await page.goto(url);
await new Promise((r) => setTimeout(r, Number(seg) * 1000));
// los Workers anidados (hilos de Emscripten dentro del Worker del motor) son objetivos del
// navegador: se piden a nivel de navegador
const browserCdp = await b.newBrowserCDPSession();
const { targetInfos } = await browserCdp.send('Target.getTargets');
console.log('objetivos:', targetInfos.map((t) => t.type + ':' + t.title).join(' | '));
for (const t of targetInfos.filter((t) => t.type === 'worker')) {
  const { sessionId } = await browserCdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: false });
  const enviar = (method, params = {}) => browserCdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: Math.floor(Math.random() * 1e9), method, params }) });
  const pausado = new Promise((res) => {
    const h = (ev) => {
      if (ev.sessionId !== sessionId) return;
      const m = JSON.parse(ev.message);
      if (m.method === 'Debugger.paused') { browserCdp.off('Target.receivedMessageFromTarget', h); res(m.params.callFrames); }
    };
    browserCdp.on('Target.receivedMessageFromTarget', h);
  });
  await enviar('Debugger.enable');
  await enviar('Debugger.pause');
  const frames = await Promise.race([pausado, new Promise((r) => setTimeout(() => r(null), 3000))]);
  console.log(`== ${t.title} ${t.url.split('/').pop()}`);
  console.log(frames ? frames.slice(0, 14).map((f) => '   ' + f.functionName).join('\n') : '   (no se pudo pausar)');
}
await b.close();
