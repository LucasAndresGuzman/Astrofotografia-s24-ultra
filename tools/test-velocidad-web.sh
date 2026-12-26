#!/usr/bin/env bash
# Prueba H5b: la tarjeta «Velocidad» de Ajustes, con el motor wasm real y en el sitio publicable
# (tools/montar-web.sh, servido como GitHub Pages: en subcarpeta y sin cabeceras; es donde están
# las tomas de ejemplo). Mide, usa lo recomendado, cancela y sale de la página a mitad.
#   tools/test-velocidad-web.sh        (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-velocidad"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
"$ROOT/tools/montar-web.sh" "$O/sitio" > /dev/null

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
RAIZ=/Astrofotografia-s24-ultra/
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --sin-aislamiento "$RAIZ=$O/sitio" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-velocidad-web.mjs" "http://127.0.0.1:$PUERTO${RAIZ}app/" "$O"
echo "H5b OK (medir los hilos en Ajustes con el motor real)"
