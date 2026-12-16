#!/usr/bin/env node
// script-siril.mjs — escribe el script de Siril que genera la app (web/app/script-siril.js, E6)
// para unas opciones en JSON. Uso: node tools/script-siril.mjs '{"tomas":{"lights":20}}' > x.ssf
// SPDX-License-Identifier: GPL-3.0-or-later
import { generarScript } from '../web/app/script-siril.js';

const r = generarScript(JSON.parse(process.argv[2] ?? '{}'));
process.stdout.write(r.texto);
for (const a of r.avisos) process.stderr.write(`aviso: ${a}\n`);
