#!/usr/bin/env bash
# La copia de un proyecto (E18d) es un ZIP correcto para otros programas: lo abre Python (zipfile
# comprueba cada CRC), con y sin ZIP64, y una copia que Python rehace comprimida la abre la app.
#   tools/test-copia.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d)"
cat > "$T/escribir.mjs" <<JS
import { writeFileSync } from 'node:fs';
import { proyectoDePrueba } from '$ROOT/web/pruebas/copia.prueba.js';
import { hacerCopia } from '$ROOT/web/app/copia.js';
const { a, repo, p } = await proyectoDePrueba();
for (const [n, limite] of [['normal'], ['zip64', 6000]])
  writeFileSync('$T/' + n + '.zip', new Uint8Array(await (await hacerCopia(a, repo, p.id, { limite })).blob.arrayBuffer()));
JS
node "$T/escribir.mjs"
python3 -I - "$T" <<'PY'
import sys, zipfile
T = sys.argv[1]
z, g = (zipfile.ZipFile(f'{T}/{n}.zip') for n in ('normal', 'zip64'))
for n, x in (('normal', z), ('ZIP64', g)):
    malo = x.testzip()
    ok = malo is None and len(x.namelist()) == 8 and x.read('resultado.fit') == bytes(i % 251 for i in range(30000))
    print(f"  {'OK   ' if ok else 'FALLO'} {n}: {len(x.namelist())} archivos, CRC correctos, resultado.fit {x.getinfo('resultado.fit').file_size} bytes")
    if not ok: sys.exit(1)
assert any(i.extra for i in g.infolist()) or open(f'{T}/zip64.zip', 'rb').read().count(b'PK\x06\x06') == 1
with zipfile.ZipFile(f'{T}/rehecha.zip', 'w', zipfile.ZIP_DEFLATED) as r:
    for i in z.infolist(): r.writestr('M42 Orión/' + i.filename, z.read(i))
PY
cat > "$T/leer.mjs" <<JS
import { readFileSync } from 'node:fs';
import { proyectoDePrueba } from '$ROOT/web/pruebas/copia.prueba.js';
import { abrirCopia, restaurarCopia } from '$ROOT/web/app/copia.js';
const { a, repo } = await proyectoDePrueba();
const copia = await abrirCopia(new Blob([readFileSync('$T/rehecha.zip')]));
const q = await restaurarCopia(a, repo, copia);
if (q.recuento.lights !== 2 || (await a.leer(repo.carpeta(q.id) + '/resultado.fit')).length !== 30000) process.exit(1);
console.log('  OK    la copia que Python rehizo comprimida, abierta en la app');
JS
node "$T/leer.mjs"
echo "Copia OK"
