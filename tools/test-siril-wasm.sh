#!/usr/bin/env bash
# Prueba de humo de siril-cli en WebAssembly (W7), con Node:
#  1. --version;
#  2. un script corto sobre el DNG sintético (LibRaw, estadística, FFTW, ondículas, OpenCV,
#     GSL y guardado FITS/TIFF/PNG);
#  3. si existe el Siril nativo de Linux (tools/build-siril-linux.sh), ejecuta lo mismo y
#     compara: la estadística de la imagen cargada y las FFT deben ser idénticas.
#   tools/test-siril-wasm.sh [carpeta de trabajo]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CLI="$ROOT/build/siril-wasm/src/siril-cli.js"
LINUX="$ROOT/build/siril-linux/src/siril-cli"
W="${1:-$ROOT/build/prueba-siril-wasm}"
[[ -f $CLI ]] || { echo "falta $CLI: ejecutá tools/build-siril-wasm.sh" >&2; exit 1; }
rm -rf "$W"; mkdir -p "$W/wasm"

echo "== --version"
v="$(node "$CLI" --version 2>/dev/null | tail -1)"
echo "  $v"; [[ $v == siril\ * ]] || { echo "  FALLA"; exit 1; }

python3 -I "$ROOT/tools/make-dng.py" "$W/wasm/prueba.dng" >/dev/null
cat > "$W/wasm/prueba.ssf" <<'SSF'
requires 1.2.0
load prueba.dng
stat
fftd magnitud fase
load prueba.dng
wavelet 4 2
wrecons 1 1 1 1
rotate 10
resample 0.5
subsky 1
stat
save prueba_fin
savetif prueba_fin
savepng prueba_fin
SSF

echo "== script en wasm"
T0=$(date +%s%N)
(cd "$W/wasm" && node "$CLI" -d "$PWD" -s prueba.ssf > siril.log 2>&1) || true
echo "  $(( ($(date +%s%N) - T0) / 1000000 )) ms"
grep -q "Script execution finished successfully" "$W/wasm/siril.log" ||
  { echo "  FALLA (ver $W/wasm/siril.log)"; tail -5 "$W/wasm/siril.log"; exit 1; }
for f in magnitud.fit fase.fit prueba_fin.fit prueba_fin.tif prueba_fin.png; do
  [[ -s $W/wasm/$f ]] || { echo "  falta $f"; exit 1; }
done
echo "  ok: script terminado y 5 archivos escritos"

if [[ -x $LINUX ]]; then
  echo "== comparación con Siril nativo de Linux"
  mkdir -p "$W/linux"; cp "$W/wasm/prueba.dng" "$W/wasm/prueba.ssf" "$W/linux/"
  (cd "$W/linux" && "$LINUX" -d "$PWD" -s prueba.ssf > siril.log 2>&1) || true
  a="$(grep -m1 'B&W layer' "$W/wasm/siril.log")"; b="$(grep -m1 'B&W layer' "$W/linux/siril.log")"
  [[ $a == "$b" ]] && echo "  estadística inicial idéntica" || { echo "  estadística distinta:"; echo "  $a"; echo "  $b"; exit 1; }
  # idénticos salvo la tarjeta DATE (hora de creación del archivo, al segundo)
  sin_fecha() { python3 -I -c 'import re,sys; sys.stdout.buffer.write(re.sub(rb"DATE    = .{70}", b"", open(sys.argv[1], "rb").read()))' "$1"; }
  for f in magnitud.fit fase.fit; do
    cmp -s <(sin_fecha "$W/wasm/$f") <(sin_fecha "$W/linux/$f") && echo "  $f idéntico" ||
      { echo "  $f DISTINTO"; exit 1; }
  done
  echo "  final (tras rotate de OpenCV; difiere en el contorno del recorte, ver notas W7):"
  echo "    wasm:  $(grep 'B&W layer' "$W/wasm/siril.log" | tail -1 | sed 's/.*Mean/Mean/')"
  echo "    linux: $(grep 'B&W layer' "$W/linux/siril.log" | tail -1 | sed 's/.*Mean/Mean/')"
fi
echo "W7 OK"
