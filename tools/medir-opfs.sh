#!/usr/bin/env bash
# Microprueba de E/S de WasmFS con OPFS en Chromium (W11b): coste por operación según el
# tamaño del bloque y efecto del búfer de stdio. Explica por qué cfitsio necesita un búfer
# grande en el navegador (native/deps/patches/wasm32/cfitsio/0001-bufer-stdio-opfs.patch).
#   tools/medir-opfs.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh" >/dev/null
O="$ROOT/build/medir-opfs"; PUERTO=${PUERTO:-8097}
mkdir -p "$O"
emcc -O2 -pthread -sWASMFS=1 -sPROXY_TO_PTHREAD=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=64MB \
  -Wno-pthreads-mem-growth "$ROOT/tools/medir-opfs.c" -o "$O/index.html"
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" /m="$O" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!; trap 'kill $SERVIDOR 2>/dev/null' EXIT
until grep -q escuchando "$O/servidor.log"; do sleep 0.2; done
node "$ROOT/tools/navegador.mjs" "http://127.0.0.1:$PUERTO/m/index.html" "FIN OK" 300
