#!/usr/bin/env bash
# Prueba G2: el motor wasm resuelve la placa del conjunto de referencia. Las fotos son
# sintéticas pero del cielo de verdad: tools/test-astrometria-web.mjs pide a Siril (wasm, con
# los catálogos de G1 en OPFS) las estrellas de cada campo, tools/cielo-real.py las pinta como
# las vería el móvil (con distorsión, gradiente y ruido) y luego se resuelven con el plan de
# web/app/astrometria.js, partiendo de un objeto conocido a varios grados del centro.
#   tools/test-astrometria-web.sh      (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-astrometria"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O/datos"
"$ROOT/tools/catalogos-web.sh" "$O/catalogos"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" /app/="$ROOT/web/app" \
  /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /catalogos/="$O/catalogos" /datos/="$O/datos" \
  > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-astrometria-web.mjs" "http://127.0.0.1:$PUERTO" "$O/datos"
echo "G2 OK (el motor wasm resuelve el conjunto de referencia)"
