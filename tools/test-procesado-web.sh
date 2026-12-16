#!/usr/bin/env bash
# Prueba E8: la pantalla de procesado con el motor wasm real. Genera un proyecto sintético
# (tools/tomas-calibracion.py: luces con viñeteo, gradiente y señal térmica + bias, oscuras y
# planas), lo importa por la interfaz, lo procesa en «Procesar» (Siril trabaja en la carpeta del
# proyecto en OPFS), descarga el FITS y mide que la calibración quitó el viñeteo, como en E6.
#   tools/test-procesado-web.sh        (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-procesado"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
python3 -I "$ROOT/tools/tomas-calibracion.py" generar "$O/tomas" --luces 8 --oscuras 5 --planas 5 --bias 5

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-procesado-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/tomas" "$O"

echo "== FITS descargado"
python3 -I "$ROOT/tools/tomas-calibracion.py" medir "$O/resultado.fit" | tee "$O/medida.txt"
python3 -I - "$O/medida.txt" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
ok = m["canales"] == 1 and (m["ancho"], m["alto"]) == (240, 160) and abs(m["gradiente"]) < 0.003
print(f"  {'OK  ' if ok else 'FALLO'} mono 240×160, gradiente {m['gradiente']} (límite |g| < 0.003: viñeteo corregido)")
sys.exit(0 if ok else 1)
PY
echo "E8 y E9 OK (procesado real en la carpeta del proyecto y visor)"
