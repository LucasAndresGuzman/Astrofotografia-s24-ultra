#!/usr/bin/env bash
# Bloque B8: ¿Siril encontraría OpenCV en su configuración para Android?
# Configura native/deps/tests/opencv-meson (copia de la comprobación de siril/meson.build)
# con los cross-files de Android y el prefijo, y compila un programa que usa OpenCV.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
ABI=arm64-v8a
PREFIX="$ROOT/native/deps/prefix/$ABI"
INI="$ROOT/build/deps/$ABI/prefix.ini"
B="$ROOT/build/prueba-opencv"
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig"
rm -rf "$B"
meson setup "$B" "$ROOT/native/deps/tests/opencv-meson" \
  --cross-file "$ROOT/native/cross/ndk-r27d.ini" \
  --cross-file "$ROOT/native/cross/android-arm64-v8a.ini" \
  --cross-file "$INI" > "$B.log" 2>&1 || { tail -25 "$B.log"; exit 1; }
grep -E "Run-time dependency opencv|Header \"opencv2/opencv_modules.hpp\" has symbol" "$B.log" | sed 's/^/  /'
ninja -C "$B" >> "$B.log" 2>&1 || { tail -25 "$B.log"; exit 1; }
P="$B/prueba-opencv"
h="$(llvm-readelf -h "$P")"; d="$(llvm-readelf -dW "$P")"
grep -q "Machine:.*AArch64" <<<"$h" || { echo "  FALLA no es ARM64"; exit 1; }
echo "  ok   prueba-opencv: ARM64, $(du -h "$P" | cut -f1), dependencias: $(grep NEEDED <<<"$d" | sed 's/.*\[\(.*\)\]/\1/' | tr '\n' ' ')"
grep -q "libc++_shared" <<<"$d" && { echo "  FALLA depende de libc++_shared.so"; exit 1; }
echo "B8 OK: la comprobación de OpenCV de Siril pasa y el programa enlaza"
