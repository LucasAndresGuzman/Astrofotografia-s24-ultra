#!/usr/bin/env bash
# Bloque W1: compila native/cross/test-wasm con el cross-file wasm32 de Emscripten y lo ejecuta
# en Node (meson test) y en Chromium sin interfaz (Playwright), servido por HTTP como en la web.
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh"
B="$ROOT/build/cross-test-wasm"
rm -rf "$B"
meson setup "$B" "$ROOT/native/cross/test-wasm" \
  --cross-file "$ROOT/native/cross/emsdk-7.0.5.ini" \
  --cross-file "$ROOT/native/cross/wasm32-emscripten.ini" >/dev/null
ninja -C "$B" >/dev/null
echo "== Node $(node --version)"
meson test -C "$B" --print-errorlogs >/dev/null && node "$B/hola.js" | sed 's/^/   /'
echo "== Chromium"
cat > "$B/index.html" <<'HTML'
<!doctype html><meta charset="utf-8"><title>prueba wasm32</title>
<script src="hola.js"></script>
HTML
PUERTO=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
python3 -m http.server "$PUERTO" --bind 127.0.0.1 --directory "$B" >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$PUERTO/" && break; sleep 0.1; done
node "$ROOT/tools/navegador.mjs" "http://127.0.0.1:$PUERTO/index.html" "FIN OK" 60 | sed 's/^/   /'
echo "W1 OK: el mismo programa wasm32 corre en Node y en Chromium"
