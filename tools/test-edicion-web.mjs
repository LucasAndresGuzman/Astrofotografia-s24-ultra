// test-edicion-web.mjs — la pantalla de edición (E10, E11) con el motor wasm real, en Chromium.
// SPDX-License-Identifier: GPL-3.0-or-later
// Uso (lo llama tools/test-edicion-web.sh): node tools/test-edicion-web.mjs URL SALIDA
//   En URL/prueba/entrada.fit está la imagen lineal (tools/edicion-siril.py lineal). Crea un
//   proyecto con ella como resultado.fit, abre «Editar» y para cada caso mueve los
//   deslizadores y botones como lo haría alguien, comprueba el comando que enseña la pantalla,
//   aplica y descarga el FITS editado en SALIDA/web-<caso>.fit. Los casos van seguidos: cada uno
//   parte de lo que dejó el anterior, como en la pantalla. Escribe SALIDA/casos.json
//   ({caso: comandos}) para que el .sh los ejecute con siril-cli y compare. Comprueba además
//   el retardo de la vista previa: arrastrar un deslizador (muchos «input» seguidos) calcula
//   una sola vista previa. Sale con 1 al primer fallo.
import { createRequire } from 'module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [url, salida] = process.argv.slice(2);

function comprobar(cond, texto) {
  if (!cond) throw new Error(`FALLO: ${texto}`);
  console.log(`  OK   ${texto}`);
}

// Cada caso: qué se toca en la pantalla y el comando que tiene que salir (escrito a mano: si
// la pantalla o edicion.js cambian el comando, la prueba lo nota)
const CASOS = {
  'auto-defecto': { pasos: [['metodo', 'auto'], ['restablecer']], comando: 'autostretch -linked -2.8 0.25' },
  'auto-canales': {
    pasos: [['metodo', 'auto'], ['deslizador', 'sombras', 750], ['deslizador', 'fondo', 300], ['casilla', 'enlazado', false]],
    comando: 'autostretch -1.5 0.19',
  },
  asinh: {
    pasos: [['metodo', 'asinh'], ['deslizador', 'fuerza', 700], ['deslizador', 'negro', 50]],
    comando: 'asinh -human 126 0.01',
  },
  ght: {
    pasos: [['metodo', 'ght'], ['deslizador', 'D', 394], ['deslizador', 'B', 200], ['deslizador', 'SP', 60],
      ['deslizador', 'LP', 10], ['deslizador', 'HP', 900], ['color', 'independiente']],
    comando: 'ght -D=4 -B=3 -SP=0.03 -LP=0.005 -HP=0.9 -independent',
  },
  'ght-luminancia': {
    pasos: [['metodo', 'ght'], ['color', 'humano']],
    comando: 'ght -D=4 -B=3 -SP=0.03 -LP=0.005 -HP=0.9 -human',
  },
  // E11: fondo, color y curvas (deslizadores de cada paso: #editar-<paso>-<parámetro>)
  'fondo-auto': {
    pasos: [['fondo', 'auto'], ['deslizador', 'fondo-escala', 556], ['metodo', 'auto'], ['restablecer']],
    comando: 'subsky -auto -scale=6 -simplified -degree=2\nautostretch -linked -2.8 0.25',
  },
  // H3: puntos puestos a mano sobre la vista previa, con el lápiz (320×200: fracciones exactas)
  'fondo-mano': {
    pasos: [['fondo', 'mano'], ['puntos', [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.95, 0.5]]]],
    comando: /^subsky -rbf -smooth=0\.5 -points=([\d.]+,[\d.]+;){4}[\d.]+,[\d.]+\nautostretch -linked -2\.8 0\.25$/,
  },
  'fondo-poli-satu': {
    pasos: [['fondo', 'poli'], ['deslizador', 'fondo-grado', 334], ['deslizador', 'color-saturacion', 700],
      ['deslizador', 'color-umbral', 250]],
    comando: 'subsky 2 -samples=20 -tolerance=1\nautostretch -linked -2.8 0.25\nsatu 0.4 0.5',
  },
  'curvas-rgb': {
    pasos: [['fondo', 'no'], ['deslizador', 'color-saturacion', 500], ['deslizador', 'curvas-sombras', 200],
      ['deslizador', 'curvas-medios', 600], ['deslizador', 'curvas-luces', 800]],
    comando: 'autostretch -linked -2.8 0.25\ncurves 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1',
  },
  'curvas-saturacion': {
    pasos: [['boton', '#editar-curvas-controles [data-valor="saturacion"]']],
    comando: 'autostretch -linked -2.8 0.25\ncurves -channel=s 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1',
  },
  todo: {
    pasos: [['fondo', 'auto'], ['metodo', 'ght'], ['deslizador', 'color-saturacion', 650],
      ['boton', '#editar-curvas-controles [data-valor="luminancia"]']],
    comando: 'subsky -auto -scale=6 -simplified -degree=2\nght -D=4 -B=3 -SP=0.03 -LP=0.005 -HP=0.9 -human\nsatu 0.3 0.5\n' +
      'curves -channel=l 0,0 0.25,0.2 0.5,0.6 0.75,0.8 1,1',
  },
};

// H3b: la zona pintada con el lápiz. Van al final: parten de «todo» y lo dejan en lo mínimo
Object.assign(CASOS, {
  'zona-dentro': {
    pasos: [['fondo', 'no'], ['metodo', 'auto'], ['boton', '#editar-color-restablecer'], ['boton', '#editar-curvas-restablecer'],
      ['boton', '#editar-zona-metodo [data-valor="si"]'], ['pincel', [[0.3, 0.3], [0.5, 0.35], [0.6, 0.5]]],
      ['deslizador', 'zona-brillo', 700], ['deslizador', 'zona-contraste', 400], ['deslizador', 'zona-saturacion', 750]],
    comando: 'autostretch -linked -2.8 0.25\nmask_from_channel -channel=0 -bitdepth=8 -filename=edicion-mascara.fit\n' +
      'curves 0,0 0.25,0.34 0.5,0.59 0.75,0.795 1,1 -mask\nsatu 0.5 0 -mask\nclear_mask',
  },
  'zona-fuera': {
    pasos: [['boton', '#editar-zona-controles [data-valor="fuera"]'], ['deslizador', 'zona-borde', 0], ['deslizador', 'zona-contraste', 500],
      ['deslizador', 'zona-saturacion', 500], ['deslizador', 'zona-brillo', 200]],
    comando: 'autostretch -linked -2.8 0.25\nmask_from_channel -channel=0 -bitdepth=8 -filename=edicion-mascara.fit -invert\n' +
      'curves 0,0 0.25,0.14875 0.5,0.365 0.75,0.64875 1,1 -mask\nclear_mask',
  },
});

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'perfil-edicion-'));
const ejecutable = process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {};
const ctx = await chromium.launchPersistentContext(perfil, {
  locale: 'es-ES',   // la página elige el idioma del navegador (E15); la prueba mira textos en español
  ...ejecutable, viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true,
});
const pagina = await ctx.newPage();
const errores = [];
pagina.on('pageerror', (e) => errores.push(e.message));
pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
const previas = () => pagina.$eval('#editar-previa', (i) => Number(i.dataset.previas));
const previaLista = (n) => pagina.waitForFunction((k) => {
  const i = document.getElementById('editar-previa');
  return i.dataset.listo === 'si' && Number(i.dataset.previas) >= k;
}, n, { timeout: 120_000 });
let rc = 0;
try {
  await pagina.goto(`${url}app/#/proyectos`);
  await pagina.waitForSelector('#lista-proyectos[data-listo="si"]', { state: 'attached' });
  const id = await pagina.evaluate(async () => {
    const { Proyectos } = await import('./proyectos.js');
    const { AlmacenOpfs } = await import('./almacen.js');
    const a = await AlmacenOpfs.abrir();
    const p = await new Proyectos(a).crear('Edición de prueba');
    await a.escribir(`proyectos/${p.id}/resultado.fit`, await (await fetch('../prueba/entrada.fit')).blob());
    return p.id;
  });
  await pagina.evaluate((i) => { location.hash = `#/editar/${i}`; }, id);
  await pagina.waitForSelector('.vista[data-vista="editar"]:not([hidden]) #editar-cuerpo[data-listo="si"]', { state: 'attached' });
  await previaLista(1);
  comprobar(await pagina.textContent('#editar-estado') === 'Vista previa a tamaño real (320×200).', 'edición: la vista previa del resultado de verdad');

  // retardo: muchos «input» seguidos (arrastrar) → una sola vista previa al dejar de mover
  await pagina.click('#editar-metodo [data-valor="asinh"]');
  await previaLista(2);
  const antes = await previas();
  await pagina.evaluate(async () => {
    const e = document.getElementById('editar-fuerza');
    for (let v = 300; v <= 700; v += 40) {
      e.value = String(v);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));   // más rápido que el retardo (250 ms)
    }
  });
  await new Promise((r) => setTimeout(r, 150));
  const durante = await previas();
  await previaLista(antes + 1);
  await new Promise((r) => setTimeout(r, 600));
  comprobar(durante === antes && await previas() === antes + 1 && await pagina.textContent('#editar-comandos') === 'asinh -human 126 0',
    `retardo: 11 movimientos seguidos → ${await previas() - antes} vista previa, al dejar de mover`);

  const casos = {};
  for (const [nombre, caso] of Object.entries(CASOS)) {
    for (const [tipo, a, b] of caso.pasos) {
      const n = await previas();
      if (tipo === 'metodo') {
        if (await pagina.getAttribute(`#editar-metodo [data-valor="${a}"]`, 'aria-pressed') === 'true') continue;
        await pagina.click(`#editar-metodo [data-valor="${a}"]`);
      } else if (tipo === 'fondo') {
        if (await pagina.getAttribute(`#editar-fondo-metodo [data-valor="${a}"]`, 'aria-pressed') === 'true') continue;
        await pagina.click(`#editar-fondo-metodo [data-valor="${a}"]`);
      } else if (tipo === 'boton') await pagina.click(a);
      else if (tipo === 'puntos') {
        await pagina.evaluate(() => scrollTo(0, 0));
        const cdp = await ctx.newCDPSession(pagina);
        for (const [fx, fy] of a) {
          const [x, y] = await pagina.evaluate(async ([p, q]) => {
            const c = document.getElementById('editar-puntos'), r = c.getBoundingClientRect();
            const z = (await import('./puntos-fondo.js')).rectImagen(c.clientWidth, c.clientHeight, 320, 200);
            return [r.left + z.x + p * z.w, r.top + z.y + q * z.h];
          }, [fx, fy]);
          for (const [type, buttons] of [['mouseMoved', 0], ['mousePressed', 1], ['mouseReleased', 0]])
            await cdp.send('Input.dispatchMouseEvent', { type, x, y, buttons, button: type === 'mouseMoved' ? 'none' : 'left', pointerType: 'pen', clickCount: 1 });
        }
        await cdp.detach();
      } else if (tipo === 'pincel') {
        // un trazo con el lápiz, en trozos
        await pagina.evaluate(() => scrollTo(0, 0));
        const cdp = await ctx.newCDPSession(pagina);
        const q = await pagina.evaluate(async (l) => {
          const c = document.getElementById('editar-pincel'), r = c.getBoundingClientRect();
          const z = (await import('./puntos-fondo.js')).rectImagen(c.clientWidth, c.clientHeight, 320, 200);
          return l.map(([p, s]) => [r.left + z.x + p * z.w, r.top + z.y + s * z.h]);
        }, a);
        const evento = (type, [x, y], buttons, button = 'left') => cdp.send('Input.dispatchMouseEvent', { type, x, y, buttons, button, pointerType: 'pen', force: buttons ? 0.6 : 0, clickCount: 1 });
        await evento('mouseMoved', q[0], 0, 'none');
        await evento('mousePressed', q[0], 1);
        for (let i = 1; i < q.length; i++) for (const k of [0.25, 0.5, 0.75, 1])
          await evento('mouseMoved', q[i].map((v, j) => q[i - 1][j] + (v - q[i - 1][j]) * k), 1);
        await evento('mouseReleased', q.at(-1), 0);
        await cdp.detach();
      } else if (tipo === 'restablecer') await pagina.click('#editar-restablecer');
      else if (tipo === 'deslizador') await pagina.fill(`#editar-${a}`, String(b));
      else if (tipo === 'casilla') await pagina.setChecked(`#editar-${a}`, b);
      else if (tipo === 'color') await pagina.click(`#editar-controles [data-valor="${a}"]`);
      await previaLista(n + 1);
    }
    const comando = await pagina.textContent('#editar-comandos');
    comprobar(caso.comando instanceof RegExp ? caso.comando.test(comando) : comando === caso.comando, `${nombre}: la pantalla da «${comando.replaceAll('\n', ' ; ')}»`);
    const aplicados = Number(await pagina.getAttribute('#editar-resultado', 'data-aplicados'));
    await pagina.click('#editar-aplicar');
    await pagina.waitForFunction((k) => Number(document.getElementById('editar-resultado').dataset.aplicados) > k, aplicados, { timeout: 120_000 });
    const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.click('#editar-bajar')]);
    await descarga.saveAs(path.join(salida, `web-${nombre}.fit`));
    casos[nombre] = comando.split('\n');
    if (comando.includes('edicion-mascara.fit')) {
      // la máscara que escribió la página, para que siril-cli use la misma
      const m = await pagina.evaluate(async (i) => {
        const a = await (await import('./almacen.js')).AlmacenOpfs.abrir();
        return Array.from(await a.leer(`proyectos/${i}/edicion-mascara.fit`));
      }, id);
      fs.writeFileSync(path.join(salida, `mascara-${nombre}.fit`), Uint8Array.from(m));
      // que sea la de ahora: el archivo se reemplaza entero, y coincide con los trazos guardados
      const igual = await pagina.evaluate(async ([i, m]) => {
        const a = await (await import('./almacen.js')).AlmacenOpfs.abrir();
        const z = JSON.parse(await a.leerTexto(`proyectos/${i}/edicion.json`)).valores.zona.si;
        const { rasterizar, suavizar, fitsMascara } = await import('./mascara.js');
        const f = fitsMascara(suavizar(rasterizar(z.trazos, 320, 200), 320, 200, z.borde), 320, 200, 320, 200);
        return { bytes: m.length, esperados: f.length, distintos: f.reduce((n, v, k) => n + (v !== m[k]), 0) };
      }, [id, m]);
      comprobar(igual.bytes === igual.esperados && igual.distintos === 0, `${nombre}: la máscara es la de los trazos y el borde de ahora (${JSON.stringify(igual)})`);
      casos[nombre] = casos[nombre].map((c) => c.replace('edicion-mascara.fit', `mascara-${nombre}.fit`));
    }
    console.log(`  ·    ${nombre}: aplicado y descargado (${descarga.suggestedFilename()})`);
  }
  fs.writeFileSync(path.join(salida, 'casos.json'), JSON.stringify(casos, null, 1));
  // arriba del todo: la vista previa es fija (sticky) y taparía los controles en fullPage
  await pagina.evaluate(() => scrollTo(0, 0));
  await pagina.screenshot({ path: path.join(salida, 'editar.png'), fullPage: true });
  // el motor no deja archivos del proyecto tomados: se puede borrar
  await pagina.evaluate(() => { location.hash = '#/proyectos'; });
  const queda = await pagina.evaluate(async (i) => {
    const { Proyectos } = await import('./proyectos.js');
    const a = await (await import('./almacen.js')).AlmacenOpfs.abrir();
    await new Proyectos(a).borrar(i);
    return (await a.listar(`proyectos/${i}`)).map((e) => e.nombre);
  }, id).catch((e) => [e.message]);
  comprobar(queda.length === 0, `el proyecto editado se puede borrar${queda.length ? `: queda ${queda}` : ''}`);
  comprobar(errores.length === 0, `sin errores en la consola${errores.length ? `: ${errores.join(' | ')}` : ''}`);
} catch (e) {
  console.error(e.message);
  await pagina.screenshot({ path: path.join(salida, 'fallo.png'), fullPage: true }).catch(() => {});
  rc = 1;
} finally {
  await ctx.close();
  fs.rmSync(perfil, { recursive: true, force: true });
}
process.exit(rc);
