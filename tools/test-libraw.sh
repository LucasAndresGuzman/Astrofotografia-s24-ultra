#!/usr/bin/env bash
# Bloque B7: comprueba que LibRaw lee un DNG.
#  1. genera un DNG sintético con valores conocidos (tools/make-dng.py);
#  2. compila para Linux el MISMO código fuente de LibRaw que la receta de Android
#     y lee el DNG con native/deps/tests/libraw-dng.c, comparando todo con lo esperado;
#  3. confirma que ese mismo programa está compilado para Android (ARM64) por la receta.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
VER="$(sed -n 's/^VERSION=//p' "$ROOT/native/deps/recipes/libraw.sh")"
SRC="$ROOT/native/deps/src/LibRaw-$VER"
B="$ROOT/build/libraw-host"
T="$ROOT/build/libraw-prueba"
mkdir -p "$T"
[[ -d $SRC ]] || { echo "falta $SRC: ejecutá native/deps/build-deps.sh libraw" >&2; exit 1; }

if [[ ! -f $B/inst/lib/libraw.a ]]; then
  echo "== LibRaw $VER para Linux (anfitrión)"
  rm -rf "$B"; mkdir -p "$B"
  ( cd "$B" && "$SRC/configure" --prefix="$B/inst" --disable-shared --disable-examples \
      --disable-openmp --enable-zlib --disable-jpeg --disable-lcms --disable-jasper \
      && make -j"$(nproc)" && make install ) >"$B.log" 2>&1 || { tail -20 "$B.log"; exit 1; }
fi
g++ -O1 -x c "$ROOT/native/deps/tests/libraw-dng.c" -x none -I"$B/inst/include" \
    "$B/inst/lib/libraw.a" -lz -lm -o "$T/libraw-dng-linux"

echo "== DNG sintético"
python3 "$ROOT/tools/make-dng.py" "$T/prueba.dng" --json "$T/esperado.json"
"$T/libraw-dng-linux" "$T/prueba.dng" > "$T/leido.json"
python3 - "$T/esperado.json" "$T/leido.json" <<'PY'
import json, sys
e, l = (json.load(open(f)) for f in sys.argv[1:])
fallos = 0
def chk(nombre, ok, det=""):
    global fallos
    print(f"  {'ok  ' if ok else 'FALLA'} {nombre} {det}")
    fallos += not ok
chk("es DNG", l["dng"] == 1)
chk("tamaño", (l["width"], l["height"]) == (e["width"], e["height"]), f'{l["width"]}x{l["height"]}')
chk("patrón Bayer", l["pattern"] == e["pattern"], l["pattern"])
chk("nivel de negro", l["black"] == e["black"], str(l["black"]))
chk("nivel de blanco", l["maximum"] == e["maximum"], str(l["maximum"]))
chk("píxeles de control", l["pixels"] == e["pixels"])
chk("suma de todos los píxeles", l["sum"] == e["sum"], str(l["sum"]))
print(f'  LibRaw {l["version"]}')
sys.exit(1 if fallos else 0)
PY

echo "== Mismo programa para Android"
P="$ROOT/build/deps/arm64-v8a/libraw/prueba"
h="$(llvm-readelf -h "$P")"; d="$(llvm-readelf -dW "$P")"
grep -q "Machine:.*AArch64" <<<"$h" && echo "  ok   libraw-dng compilado para ARM64"
grep -q "libc++_shared" <<<"$d" && { echo "  FALLA depende de libc++_shared.so"; exit 1; }
echo "  ok   sin libc++_shared.so (C++ estático); dependencias: $(grep NEEDED <<<"$d" | sed 's/.*\[\(.*\)\]/\1/' | tr '\n' ' ')"
echo "B7 OK: LibRaw lee el DNG"
