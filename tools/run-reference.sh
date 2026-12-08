#!/usr/bin/env bash
# Prueba de referencia de extremo a extremo (bloque A4):
# genera 20 tomas sintéticas, las procesa con siril-cli y comprueba las métricas.
# Uso: tools/run-reference.sh [ruta/a/siril-cli]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SIRIL="${1:-/home/user/build/siril-linux/src/siril-cli}"
G="$ROOT/data/generated/ref"
rm -rf "$G"
python3 -I "$ROOT/tools/testdata.py" generate "$G" --n 20 --seed 42
"$SIRIL" -d "$G" -s "$ROOT/data/reference/pipeline.ssf" > "$G/siril.log" 2>&1 \
  || { tail -20 "$G/siril.log"; exit 1; }
python3 -I "$ROOT/tools/testdata.py" metrics "$G/truth.fits" "$G/lights/light_001.fits" "$G/result.fit" \
  --meta "$G/meta.json" --seq "$G/process/light_.seq" --json "$G/metrics.json" \
  --preview "$G/preview.png" > /dev/null
python3 -I - "$G/metrics.json" "$ROOT/data/reference/limits.json" <<'PY'
import json, sys
m, lim = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
ok = True
for k, (op, v) in lim.items():
    good = m[k] >= v if op == ">=" else m[k] <= v
    ok &= good
    print(f"{'OK ' if good else 'FALLO'} {k} = {m[k]}  (límite {op} {v})")
sys.exit(0 if ok else 1)
PY
