#!/usr/bin/env bash
# Bloques B8 y W5: ¿Siril encontraría OpenCV en su configuración?
# Configura native/deps/tests/opencv-meson (copia de la comprobación de siril/meson.build)
# con los cross-files del destino y su prefijo, y compila un programa que usa OpenCV.
# Uso: tools/test-opencv.sh [-a arm64-v8a|wasm32]
#   arm64-v8a (por defecto): comprueba que el programa es ARM64 y sin libc++_shared.so.
#   wasm32: además lo EJECUTA en Node (homografía RANSAC y demás).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ABI=arm64-v8a
[[ ${1:-} == -a ]] && ABI="$2"
PREFIX="$ROOT/native/deps/prefix/$ABI"
INI="$ROOT/build/deps/$ABI/prefix.ini"
B="$ROOT/build/prueba-opencv-$ABI"
[[ -f $INI ]] || { echo "falta $INI: ejecutá native/deps/build-deps.sh -a $ABI opencv" >&2; exit 1; }
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig:$PREFIX/share/pkgconfig"
case "$ABI" in
  arm64-v8a)
    source "$ROOT/tools/android-env.sh"
    CROSS=(--cross-file "$ROOT/native/cross/ndk-r27d.ini" --cross-file "$ROOT/native/cross/android-arm64-v8a.ini") ;;
  wasm32)
    source "$ROOT/tools/emsdk-env.sh"
    CROSS=(--cross-file "$ROOT/native/cross/emsdk-7.0.5.ini" --cross-file "$ROOT/native/cross/wasm32-emscripten.ini") ;;
  *) echo "ABI desconocida: $ABI" >&2; exit 2 ;;
esac
rm -rf "$B"
meson setup "$B" "$ROOT/native/deps/tests/opencv-meson" "${CROSS[@]}" --cross-file "$INI" \
  > "$B.log" 2>&1 || { tail -25 "$B.log"; exit 1; }
grep -E "Run-time dependency opencv|Header \"opencv2/opencv_modules.hpp\" has symbol" "$B.log" | sed 's/^/  /'
ninja -C "$B" >> "$B.log" 2>&1 || { tail -25 "$B.log"; exit 1; }

if [[ $ABI == wasm32 ]]; then
  P="$B/prueba-opencv.js"
  [[ -f $P && -f ${P%.js}.wasm ]] || { echo "  FALLA no se generó prueba-opencv.js/.wasm"; exit 1; }
  t0=$(date +%s%N)
  node "$P" || { echo "  FALLA la prueba falla en Node (rc=$?)"; exit 1; }
  echo "  ok   prueba-opencv en Node: homografía RANSAC, afín parcial, warpPerspective y" \
       "SphericalWarper ($(( ($(date +%s%N) - t0) / 1000000 )) ms, .wasm de $(du -h "${P%.js}.wasm" | cut -f1))"
  echo "W5 OK: la comprobación de OpenCV de Siril pasa y el programa funciona en Node"
  exit 0
fi
P="$B/prueba-opencv"
h="$(llvm-readelf -h "$P")"; d="$(llvm-readelf -dW "$P")"
grep -q "Machine:.*AArch64" <<<"$h" || { echo "  FALLA no es ARM64"; exit 1; }
echo "  ok   prueba-opencv: ARM64, $(du -h "$P" | cut -f1), dependencias: $(grep NEEDED <<<"$d" | sed 's/.*\[\(.*\)\]/\1/' | tr '\n' ' ')"
grep -q "libc++_shared" <<<"$d" && { echo "  FALLA depende de libc++_shared.so"; exit 1; }
echo "B8 OK: la comprobación de OpenCV de Siril pasa y el programa enlaza"
