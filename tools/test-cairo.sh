#!/usr/bin/env bash
# Bloque B10: comprueba que cairo dibuja.
#  1. compila para Linux el MISMO código fuente de cairo que la receta de Android
#     (con pixman/freetype/libpng del sistema) y ejecuta native/deps/tests/cairo-png.c;
#  2. comprueba los píxeles del PNG y que el SVG sea válido;
#  3. confirma que el mismo programa está compilado para Android (ARM64) por la receta.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
VER="$(sed -n 's/^VERSION=//p' "$ROOT/native/deps/recipes/cairo.sh")"
SRC="$ROOT/native/deps/src/cairo-$VER"
B="$ROOT/build/cairo-host"
T="$ROOT/build/cairo-prueba"
mkdir -p "$T"
[[ -d $SRC ]] || { echo "falta $SRC: ejecutá native/deps/build-deps.sh cairo" >&2; exit 1; }
if [[ ! -f $B/inst/lib/libcairo.a ]]; then
  echo "== cairo $VER para Linux (anfitrión)"
  rm -rf "$B"
  { env -u PKG_CONFIG_LIBDIR meson setup "$B" "$SRC" --prefix="$B/inst" --libdir=lib \
      --default-library=static --buildtype=release \
      -Dfreetype=enabled -Dfontconfig=disabled -Dpng=enabled -Dzlib=enabled \
      -Dxlib=disabled -Dxcb=disabled -Dquartz=disabled -Ddwrite=disabled -Dtee=disabled \
      -Dglib=disabled -Dspectre=disabled -Dlzo=disabled -Dsymbol-lookup=disabled \
      -Dgtk2-utils=disabled -Dtests=disabled -Dgtk_doc=false \
    && ninja -C "$B" install; } >"$B.log" 2>&1 || { tail -20 "$B.log"; exit 1; }
fi
cc -O1 "$ROOT/native/deps/tests/cairo-png.c" -I"$B/inst/include/cairo" "$B/inst/lib/libcairo.a" \
   $(pkg-config --libs pixman-1 freetype2 libpng zlib) -lm -o "$T/cairo-png-linux"
"$T/cairo-png-linux" "$T/grafico.png" "$T/grafico.svg"
python3 - "$T/grafico.png" "$T/grafico.svg" <<'PY'
import sys
from xml.dom import minidom
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
fallos = 0
def chk(n, ok, d=""):
    global fallos; print(f"  {'ok  ' if ok else 'FALLA'} {n} {d}"); fallos += not ok
chk("tamaño PNG", im.size == (320, 200), str(im.size))
chk("estrella blanca en (50,50)", im.getpixel((50, 50)) == (255, 255, 255), str(im.getpixel((50, 50))))
chk("cielo oscuro en (5,5)", sum(im.getpixel((5, 5))) < 60, str(im.getpixel((5, 5))))
verdes = sum(1 for x in range(100, 300) for y in range(50, 150) if im.getpixel((x, y))[1] > 150 and im.getpixel((x, y))[0] < 120)
chk("curva verde dibujada", verdes > 300, f"{verdes} píxeles")
svg = minidom.parse(sys.argv[2]).documentElement
chk("SVG válido", svg.tagName == "svg" and svg.getAttribute("width").startswith("320"), svg.getAttribute("width"))
sys.exit(1 if fallos else 0)
PY
P="$ROOT/build/deps/arm64-v8a/cairo/prueba"
grep -q "Machine:.*AArch64" <<<"$(llvm-readelf -h "$P")" && echo "  ok   cairo-png compilado para ARM64 ($(llvm-readelf -dW "$P" | grep NEEDED | sed 's/.*\[\(.*\)\]/\1/' | tr '\n' ' '))"
echo "B10 OK: cairo dibuja PNG y SVG"
