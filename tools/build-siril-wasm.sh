#!/usr/bin/env bash
# Compila Siril para WebAssembly (wasm32, etapa W) con Emscripten. Mismo método que
# tools/build-siril-android.sh; con OpenMP desde W11.
#  1. copia siril/ (submódulo, no se toca) a build/siril-src y aplica native/patches/*.patch;
#  2. configura con los cross-files de Emscripten, el prefijo wasm32 y las mismas opciones
#     que Android;
#  3. compila con "ninja -k 0" (sigue tras los errores) y resume los errores en
#     build/siril-wasm-errores.txt.
#   [SIMD=0] tools/build-siril-wasm.sh [--solo-configurar]
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh" >/dev/null
ABI=wasm32
PREFIX="$ROOT/native/deps/prefix/$ABI"
INI="$ROOT/build/deps/$ABI/prefix.ini"
SRC="$ROOT/build/siril-src-wasm"
B="$ROOT/build/siril-wasm"
LOG="$ROOT/build/siril-wasm.log"
ERR="$ROOT/build/siril-wasm-errores.txt"
[[ -f $INI ]] || { echo "falta $INI: ejecutá native/deps/build-deps.sh" >&2; exit 1; }
# Sin PKG_CONFIG_LIBDIR en el entorno: las dependencias wasm las encuentra Meson por el
# pkg_config_libdir de prefix.ini, y así las herramientas del anfitrión (glib-compile-resources,
# que se busca con dependency(..., native: true)) salen del sistema y no del prefijo wasm32.
unset PKG_CONFIG_LIBDIR PKG_CONFIG_PATH

echo "== Fuente parcheada en $SRC"
rm -rf "$SRC"; mkdir -p "$SRC"
tar -C "$ROOT/siril" --exclude=.git -cf - . | tar -C "$SRC" -xf -
for p in "$ROOT"/native/patches/[0-9]*.patch; do
  [[ -f $p ]] || continue
  if patch -d "$SRC" -p1 --forward --fuzz=0 --quiet < "$p"; then
    echo "  ok   $(basename "$p")"
  else
    echo "  FALLA $(basename "$p") no aplica"; exit 1
  fi
done

# Cuarto cross-file: opciones de enlace de Siril (sustituyen a las de prefix.ini, así que se
# repiten las comunes: hilos, excepciones y setjmp de wasm).
#  -O2 también al enlazar: si no, emcc enlaza las variantes de depuración de libc y libc++.
#  Memoria que crece hasta 4 GB (máximo de wasm32; por defecto queda fija en 16 MB).
#  Pilas de 8 MB (hilo principal) y 2 MB (resto de hilos): por defecto son 64 KB.
#  OpenMP (W11): el runtime lo pone Emscripten (libopenmp de LLVM) al enlazar con -fopenmp,
#  que añade dependency('openmp') de Meson.
#  NODERAWFS + EXIT_RUNTIME: versión de prueba para Node con acceso a los archivos de la
#  máquina (W7/W8). La del navegador (W9) usará otro sistema de archivos.
#  SIMD de WebAssembly (-msimd128) también en Siril (W11: −10 % de tiempo con 1 hilo, mismas
#  métricas). No añade requisitos: FFTW y OpenCV ya lo usan (Chrome 91+, Firefox 89+,
#  Safari 16.4+). SIMD=0 lo quita, para comparar.
SIMD_ARG=""; [[ ${SIMD:-1} == 1 ]] && SIMD_ARG="'-msimd128'"
mkdir -p "$ROOT/build"
# --one-caller-inline-max-function-size=0 (H5): wasm-opt no mete en su único llamador lo que clang dejó
# aparte. Un bucle largo dentro de una sola llamada se queda en el código sin optimizar de V8 (parche 0021).
SIRIL_INI="$ROOT/build/siril-wasm.ini"
cat > "$SIRIL_INI" <<INI
[constants]
siril_link = ['-L' + pfx / 'lib', '-pthread', '-fwasm-exceptions', '-sSUPPORT_LONGJMP=wasm',
  '-O2', '-sALLOW_MEMORY_GROWTH=1', '-sMAXIMUM_MEMORY=4GB', '-sSTACK_SIZE=8MB',
  '-sDEFAULT_PTHREAD_STACK_SIZE=2MB', '-sNODERAWFS=1', '-sEXIT_RUNTIME=1',
  '-sBINARYEN_EXTRA_PASSES=--one-caller-inline-max-function-size=0']

siril_c = ['-I' + pfx / 'include', '-pthread', '-sSUPPORT_LONGJMP=wasm'] + [$SIMD_ARG]

[built-in options]
c_args = common_args + siril_c
cpp_args = common_args + siril_c + ['-fwasm-exceptions']
c_link_args = common_link_args + siril_link
cpp_link_args = common_link_args + siril_link
INI

echo "== Configuración (registro: $LOG)"
rm -rf "$B"
# build/siril-src no es un repositorio: sin GIT_DIR, el "git show" de meson.build encuentra el
# de este proyecto y la versión saldría con nuestro commit en vez del de Siril (visto en C4b).
GIT_DIR=$(git -C "$ROOT/siril" rev-parse --absolute-git-dir) \
meson setup "$B" "$SRC" \
  --cross-file "$ROOT/native/cross/emsdk-7.0.5.ini" \
  --cross-file "$ROOT/native/cross/wasm32-emscripten.ini" \
  --cross-file "$INI" --cross-file "$SIRIL_INI" \
  --buildtype=release --default-library=static \
  -Dgtk=false -Dopenmp=true -Dlibraw=true -Dlibtiff=true -Dlibjpeg=true -Dlibpng=true \
  -Dexiv2=false -Dlibcurl=false -Dsqlite=false -Dlibjxl=false -Dlibheif=false -DlibXISF=false \
  -Dffms2=false -Dffmpeg=false -Dlibgit2=false -Dcriterion=false -Darch_native=false \
  -Drelocatable-bundle=yes > "$LOG" 2>&1
if [[ $? -ne 0 ]]; then
  echo "  FALLA la configuración:"; grep -E "ERROR|error" "$LOG" | tail -10; exit 1
fi
echo "  ok   configurado"
[[ ${1:-} == --solo-configurar ]] && exit 0

echo "== Compilación con ninja -k 0"
T0=$SECONDS
ninja -C "$B" -k 0 >> "$LOG" 2>&1; RC=$?
echo "  ninja terminó con código $RC en $((SECONDS - T0)) s"
# Resumen: errores únicos (archivo: mensaje) y conteo por carpeta.
grep -E "^[^ ]+:[0-9]+:[0-9]+: (fatal )?error:" "$LOG" | sed "s|$SRC/||; s|\.\./||g" | sort -u > "$ERR"
grep -E "^(wasm-ld|emcc|em\+\+|clang.*): error:" "$LOG" | sort | uniq -c | sort -rn >> "$ERR"
echo "  errores únicos: $(wc -l < "$ERR") (detalle: $ERR)"
cut -d: -f1 "$ERR" | grep -oE "^(src/)?[a-z_A-Z0-9-]+(/[a-z_A-Z0-9-]+)?" | sort | uniq -c | sort -rn | head -15
exit $RC
