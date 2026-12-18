#!/usr/bin/env bash
# Prueba E14: apilar 60 tomas de 12 MP con el motor wasm real sin pasar del límite de memoria
# que sale de la RAM del dispositivo. Genera las tomas (tools/tomas-grandes.py, 60 × 4000×3000
# de 16 bits, 1,4 GB), el navegador dice tener 4 GB de RAM (límite automático: 1024 MB) y
# tools/test-memoria-web.mjs las importa, procesa y mide; contraprueba sin límite.
#   tools/test-memoria-web.sh [GB]     (necesita tools/build-siril-web.sh; unos 7 GB de disco)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-memoria"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
echo "== 60 tomas de 12 MP"
python3 -I "$ROOT/tools/tomas-grandes.py" "$O/tomas" --luces 60 --tamano 4000x3000
du -sh "$O/tomas"

# la tarjeta de catálogos de Ajustes (G1b) pide el índice: catálogos falsos, sin 404 en la consola
python3 -I "$ROOT/tools/catalogos-prueba.py" "$O/catalogos"
PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /catalogos/="$O/catalogos" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-memoria-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/tomas" "$O" "${1:-4}"
# las tomas ya no hacen falta (1,4 GB)
rm -rf "$O/tomas"
echo "E14 OK (60 tomas de 12 MP apiladas sin pasar del límite de memoria)"
