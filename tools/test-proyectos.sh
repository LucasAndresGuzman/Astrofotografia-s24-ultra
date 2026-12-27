#!/usr/bin/env bash
# Pruebas unitarias del repositorio de proyectos (E2): web/pruebas/proyectos.prueba.js en Node
# (almacén en memoria) y en Chromium (OPFS real). No necesita el motor wasm.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-proyectos"
rm -rf "$O"; mkdir -p "$O"
PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" /app/="$ROOT/web/app" /pruebas/="$ROOT/web/pruebas" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done
# la lista de objetos del cielo (G2b) tiene que estar al día con su generador
python3 -I "$ROOT/tools/objetos-cielo.py" --comprobar
# y la lista de comandos de Siril de la consola (H4), con el código de Siril
python3 -I "$ROOT/tools/comandos-siril.py" --comprobar
# y las licencias (I2): al día, y nada sin declarar en lo que lleva el motor
python3 -I "$ROOT/tools/licencias.py" --comprobar
# y la guía de uso (I5): botones, capturas y enlaces que existen
node "$ROOT/tools/comprobar-guia.mjs"
# y la ficha de tienda y la política de privacidad (I3)
python3 -I "$ROOT/tools/comprobar-tienda.py"
node "$ROOT/tools/test-proyectos.mjs" "http://127.0.0.1:$PUERTO"
