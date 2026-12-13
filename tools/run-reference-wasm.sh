#!/usr/bin/env bash
# Prueba de referencia de extremo a extremo en WebAssembly (W8), con Node.
#  1. escena de las tomas con tools/testdata.py (20 tomas, semilla 42, como A4/C4);
#  2. generar-tomas compilado para wasm crea las tomas y la verdad sin ruido; se comparan
#     con las del generar-tomas nativo (gcc), que deben salir idénticas;
#  3. siril-cli.wasm ejecuta data/reference/pipeline.ssf (convertir, alinear, apilar);
#  4. métricas de tools/testdata.py frente a data/reference/limits.json;
#  5. si existe el Siril nativo de Linux, procesa las mismas tomas y se comparan métricas.
#   tools/run-reference-wasm.sh [carpeta de trabajo]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLI="$ROOT/build/siril-wasm/src/siril-cli.js"
LINUX="$ROOT/build/siril-linux/src/siril-cli"
W="${1:-$ROOT/build/referencia-wasm}"
[[ -f $CLI ]] || { echo "falta $CLI: ejecutá tools/build-siril-wasm.sh" >&2; exit 1; }
source "$ROOT/tools/emsdk-env.sh" >/dev/null
ms() { echo $(( ($(date +%s%N) - $1) / 1000000 )); }
rm -rf "$W"; mkdir -p "$W/bin"

echo "== 1. escena"
python3 -I "$ROOT/tools/testdata.py" escena "$W/escena.txt" "$W/meta.json" --n 20 --seed 42 >/dev/null
echo "  $W/escena.txt"

echo "== 2. generar-tomas (wasm y nativo)"
emcc -O2 -Wall -Wextra -Werror -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 \
  -o "$W/bin/generar-tomas.js" "$ROOT/native/runtime/generar-tomas.c" -lm
gcc -O2 -Wall -Wextra -Werror -o "$W/bin/generar-tomas" "$ROOT/native/runtime/generar-tomas.c" -lm
mkdir -p "$W/wasm/lights" "$W/nativo/lights"
t=$(date +%s%N)
node "$W/bin/generar-tomas.js" "$W/escena.txt" "$W/wasm/lights" --verdad "$W/wasm/truth.fits" > "$W/generar-tomas.log"
echo "  wasm: $(ls "$W/wasm/lights" | wc -l) tomas en $(ms "$t") ms"
"$W/bin/generar-tomas" "$W/escena.txt" "$W/nativo/lights" --verdad "$W/nativo/truth.fits" > /dev/null
distintas=0
for f in "$W"/nativo/lights/*.fits "$W/nativo/truth.fits"; do
  cmp -s "$f" "${f/\/nativo\//\/wasm\/}" || distintas=$((distintas + 1))
done
if [[ $distintas -eq 0 ]]; then echo "  OK   las 20 tomas y la verdad son idénticas a las nativas"
else echo "  AVISO $distintas archivos difieren de los nativos (ver notas W8)"; fi

echo "== 3. pipeline de referencia con siril-cli.wasm"
t=$(date +%s%N)
node "$CLI" -d "$W/wasm" -s "$ROOT/data/reference/pipeline.ssf" > "$W/wasm/siril.log" 2>&1 ||
  { tail -20 "$W/wasm/siril.log"; exit 1; }
T_WASM=$(ms "$t")
grep -q "Script execution finished successfully" "$W/wasm/siril.log" ||
  { echo "  FALLO (ver $W/wasm/siril.log)"; tail -10 "$W/wasm/siril.log"; exit 1; }
echo "  terminado en $T_WASM ms"

metricas() {  # carpeta -> metrics.json
  python3 -I "$ROOT/tools/testdata.py" metrics "$1/truth.fits" "$1/lights/light_001.fits" "$1/result.fit" \
    --meta "$W/meta.json" --seq "$1/process/light_.seq" --json "$1/metrics.json" \
    --preview "$1/preview.png" > /dev/null
}

echo "== 4. métricas (wasm) frente a los límites"
metricas "$W/wasm"
python3 -I - "$W/wasm/metrics.json" "$ROOT/data/reference/limits.json" <<'PY'
import json, sys
m, lim = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
ok = True
for k, (op, v) in lim.items():
    good = m[k] >= v if op == ">=" else m[k] <= v
    ok &= good
    print(f"  {'OK   ' if good else 'FALLO'} {k} = {m[k]}  (límite {op} {v})")
sys.exit(0 if ok else 1)
PY

if [[ -x $LINUX ]]; then
  echo "== 5. Siril nativo de Linux con las mismas tomas"
  t=$(date +%s%N)
  "$LINUX" -d "$W/nativo" -s "$ROOT/data/reference/pipeline.ssf" > "$W/nativo/siril.log" 2>&1 ||
    { tail -20 "$W/nativo/siril.log"; exit 1; }
  echo "  terminado en $(ms "$t") ms (con OpenMP; wasm: $T_WASM ms con 1 hilo)"
  metricas "$W/nativo"
  python3 -I - "$W/wasm/metrics.json" "$W/nativo/metrics.json" <<'PY'
import json, sys
a, b = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
print(f"  {'métrica':24} {'wasm':>12} {'Linux':>12}")
for k in a:
    print(f"  {k:24} {str(a[k]):>12} {str(b[k]):>12}{'' if a[k] == b[k] else '   ≠'}")
PY
fi
echo "W8 OK"
