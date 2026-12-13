#!/usr/bin/env bash
# Medidas de W11: apila el conjunto de referencia en Chromium (web/pruebas/apilar.html) con
# distinto número de hilos de OpenMP y saca tiempos por comando y memoria del motor.
#   tools/medir-web.sh [hilos…]     (por defecto: 1 2 4; ALMACENAMIENTO=opfs, REPETICIONES=3)
# Cada caso se repite y se da la mediana (los tiempos varían de una ejecución a otra).
# Necesita tools/build-siril-web.sh y las tomas de tools/run-reference-wasm.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W="$ROOT/build/referencia-wasm"
O="$ROOT/build/medir-web"
HILOS=("$@"); [[ ${#HILOS[@]} -gt 0 ]] || HILOS=(1 2 4)
ALM="${ALMACENAMIENTO:-memoria}"
REP="${REPETICIONES:-3}"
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

echo "Chromium, archivos en $ALM, mediana de $REP ejecuciones por caso"
printf '%-6s %11s %11s %11s %9s %13s %11s\n' hilos convert register stack total "memoria wasm" "en uso"
for h in "${HILOS[@]}"; do
  for r in $(seq "$REP"); do
    node "$ROOT/tools/navegador.mjs" \
      "http://127.0.0.1:$PUERTO/pruebas/apilar.html?almacenamiento=$ALM&hilos=$h" "FIN OK" 900 \
      > "$O/hilos-$h-$r.log" 2>&1 || { tail -20 "$O/hilos-$h-$r.log"; exit 1; }
  done
  python3 -I - "$h" "$O"/hilos-"$h"-*.log <<'PY'
import re, statistics, sys
h, logs = sys.argv[1], [open(f).read() for f in sys.argv[2:]]
med = lambda xs: statistics.median(xs)
ms = lambda c: med([int(re.search(r"ok\s+(\d+) ms\s+" + c, t).group(1)) for t in logs])
tot = med([float(re.search(r"apilado en ([\d.]+) s", t).group(1)) for t in logs])
res = max(int(re.search(r"reservada (\d+) MB", t).group(1)) for t in logs)
uso = max(int(re.search(r"en uso (\d+) MB", t).group(1)) for t in logs)
print(f"{h:<6} {ms('convert'):>8} ms {ms('register'):>8} ms {ms('stack'):>8} ms {tot:>7} s"
      f" {res:>10} MB {uso:>8} MB")
PY
done
grep -h "núcleos" "$O/hilos-${HILOS[-1]}-1.log" | sed 's/^/  /'
