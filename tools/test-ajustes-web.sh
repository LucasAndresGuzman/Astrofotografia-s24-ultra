#!/usr/bin/env bash
# Prueba E13: los ajustes de procesado (hilos, memoria, resolución, 16/32 bits, borrar los
# intermedios) llegan a Siril, con el motor wasm real. Genera un proyecto sintético en color de
# 480×320 (tools/tomas-calibracion.py), lo procesa con ajustes elegidos en la interfaz y otra vez
# con los de por defecto (contraprueba), y mide los dos FITS descargados.
#   tools/test-ajustes-web.sh        (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-ajustes"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
python3 -I "$ROOT/tools/tomas-calibracion.py" generar "$O/tomas" --luces 6 --oscuras 3 --planas 3 --bias 3 --color --tamano 480x320

# la tarjeta de catálogos de Ajustes (G1b) pide el índice: catálogos falsos, sin 404 en la consola
python3 -I "$ROOT/tools/catalogos-prueba.py" "$O/catalogos"
PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /catalogos/="$O/catalogos" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-ajustes-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/tomas" "$O"

echo "== FITS descargados"
fallos=0
# medir NOMBRE CONDICIÓN (Python sobre m)
medir() {
  local m
  m=$(python3 -I "$ROOT/tools/tomas-calibracion.py" medir "$O/$1.fit")
  if python3 -I -c "import json,sys; m=json.loads(sys.argv[1]); sys.exit(0 if ($2) else 1)" "$m"; then
    echo "  OK    $1: $m"
  else
    echo "  FALLO $1: $m no cumple $2"; fallos=$((fallos + 1))
  fi
}
medir reducido 'm["canales"] == 3 and (m["ancho"], m["alto"]) == (240, 160) and m["bitpix"] == 16 and abs(m["gradiente"]) < 0.003'
medir completo 'm["canales"] == 3 and (m["ancho"], m["alto"]) == (480, 320) and m["bitpix"] == -32 and abs(m["gradiente"]) < 0.003'
if ((fallos)); then echo "$fallos fallo(s)"; exit 1; fi
echo "E13 OK (los ajustes llegan a Siril: setcpu, setmem, set16bits/set32bits, seqresample)"
