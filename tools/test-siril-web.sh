#!/usr/bin/env bash
# Prueba W9: apila el conjunto de referencia en Chromium a través de la API JavaScript del
# motor (web/motor/siril.js → Web Worker → siril-motor.wasm), con los archivos en memoria y
# en OPFS, y mide el resultado con los límites de data/reference/limits.json.
#   tools/test-siril-web.sh [memoria|opfs …]     (por defecto, los dos)
# Necesita tools/build-siril-web.sh y las tomas de tools/run-reference-wasm.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W="$ROOT/build/referencia-wasm"
O="$ROOT/build/prueba-web"
MODOS=("$@"); [[ ${#MODOS[@]} -gt 0 ]] || MODOS=(memoria opfs)
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -f $W/wasm/lights/light_001.fits ]] || { echo "faltan las tomas: tools/run-reference-wasm.sh" >&2; exit 1; }

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
rm -rf "$O"; mkdir -p "$O"
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --subidas "$O/subidas" \
  /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /datos/="$W/wasm/lights" \
  /referencia/="$ROOT/data/reference" /pruebas/="$ROOT/web/pruebas" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

for modo in "${MODOS[@]}"; do
  echo "== Chromium, archivos en $modo"
  node "$ROOT/tools/navegador.mjs" "http://127.0.0.1:$PUERTO/pruebas/apilar.html?almacenamiento=$modo" \
    "FIN OK" 600 > "$O/$modo.log" 2>&1 || { tail -30 "$O/$modo.log"; exit 1; }
  grep -v "progreso:" "$O/$modo.log" | sed 's/^/  /'
  D="$O/$modo"; mkdir -p "$D/process"
  mv "$O/subidas/result.fit" "$D/"; mv "$O/subidas/light_.seq" "$D/process/"

  echo "== métricas ($modo) frente a los límites"
  python3 -I "$ROOT/tools/testdata.py" metrics "$W/wasm/truth.fits" "$W/wasm/lights/light_001.fits" \
    "$D/result.fit" --meta "$W/meta.json" --seq "$D/process/light_.seq" --json "$D/metrics.json" > /dev/null
  python3 -I - "$D/metrics.json" "$ROOT/data/reference/limits.json" "$W/wasm/metrics.json" <<'PY'
import json, sys
m, lim, w8 = (json.load(open(a)) for a in sys.argv[1:4])
ok = True
for k, (op, v) in lim.items():
    good = m[k] >= v if op == ">=" else m[k] <= v
    ok &= good
    print(f"  {'OK   ' if good else 'FALLO'} {k} = {m[k]}  (límite {op} {v})")
dif = [k for k in m if m[k] != w8.get(k)]
print("  métricas idénticas a siril-cli.wasm (W8)" if not dif else f"  distintas de W8: {dif}")
sys.exit(0 if ok else 1)
PY
done
echo "W9 OK"
