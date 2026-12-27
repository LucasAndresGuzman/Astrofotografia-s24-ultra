#!/usr/bin/env node
// comprobar-guia.mjs — la guía de uso y el mensaje a Siril no se quedan viejos (I5).
//   node tools/comprobar-guia.mjs
// 1. En docs/guia-de-uso.md, la negrita es para los textos de la interfaz: cada uno tiene que
//    existir en web/app (o estar en ENFASIS). Falla si un botón cambia de nombre.
// 2. En los dos documentos y en sus notas, los enlaces y las imágenes del repositorio existen, y
//    los enlaces a apartados (#…) llevan a un título.
// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../web/app/textos-en.js';
import { textosHtml } from '../web/pruebas/textos.prueba.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUIA = 'docs/guia-de-uso.md';
const DOCUMENTOS = [GUIA, 'docs/mensaje-free-astro.md', 'docs/notas/i5-contacto.md', 'README.md'];
// negritas de la guía que no son textos de la interfaz
const ENFASIS = new Set(['Abrir la app:', 'Sin señal en el campo:', 'Trípode', 'Modo Pro', 'Exposición corta',
  'De 15 a 30 fotos iguales', 'Para empezar', 'Exporta lo que quieras conservar', 'Para avisar de un fallo:']);

const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const plano = (s) => s.replace(/\s+/g, ' ').trim();
const fallos = [];

// las cámaras (1×, 3×, 5×) se escriben igual en los dos idiomas y no pasan por textos-en.js
const camaras = [...leer('web/app/vista-astrometria.js').matchAll(/'(\d×)'/g)].map((m) => m[1]);
const textos = new Set([...Object.keys(EN), ...textosHtml(leer('web/app/index.html')), ...camaras].map(plano));
const negritas = [...leer(GUIA).matchAll(/\*\*([^*]+)\*\*/g)].map((m) => plano(m[1]));
for (const n of new Set(negritas))
  if (!textos.has(n) && !ENFASIS.has(n)) fallos.push(`${GUIA}: «${n}» no es un texto de la interfaz`);
for (const e of ENFASIS) if (!negritas.includes(e)) fallos.push(`ENFASIS: «${e}» ya no está en la guía`);

// el ancla que pone GitHub a un título
const ancla = (t) => t.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
let enlaces = 0;
for (const doc of DOCUMENTOS) {
  const texto = leer(doc);
  const destinos = [...texto.matchAll(/\]\(([^)\s]+)\)/g), ...texto.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]);
  for (const d of destinos) {
    if (/^https?:/.test(d)) continue;
    enlaces++;
    const [archivo, apartado] = d.split('#');
    const destino = archivo ? path.join(path.dirname(doc), archivo) : doc;
    if (!fs.existsSync(path.join(RAIZ, destino))) { fallos.push(`${doc}: no existe ${d}`); continue; }
    if (apartado === undefined) continue;
    const titulos = [...leer(destino).matchAll(/^#+ (.+)$/gm)].map((m) => ancla(m[1]));
    if (!titulos.includes(decodeURIComponent(apartado))) fallos.push(`${doc}: no hay apartado ${d}`);
  }
}

if (fallos.length) { console.error(fallos.map((f) => `FALLO ${f}`).join('\n')); process.exit(1); }
console.log(`OK guía de uso (I5): ${new Set(negritas).size - ENFASIS.size} textos de la interfaz y ${enlaces} enlaces`);
