#!/usr/bin/env bash
# Compila Siril para Android arm64-v8a (etapa C).
#  1. copia siril/ (submódulo, no se toca) a build/siril-src y aplica native/patches/*.patch;
#  2. configura con los cross-files de Android, el prefijo de dependencias y las opciones de
#     docs/configuracion-android.md;
#  3. compila con "ninja -k 0" (sigue tras los errores) y resume los errores en
#     build/siril-android-errores.txt.
#   tools/build-siril-android.sh [--solo-configurar]
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
ABI=arm64-v8a
PREFIX="$ROOT/native/deps/prefix/$ABI"
INI="$ROOT/build/deps/$ABI/prefix.ini"
SRC="$ROOT/build/siril-src"
B="$ROOT/build/siril-android"
LOG="$ROOT/build/siril-android.log"
ERR="$ROOT/build/siril-android-errores.txt"
[[ -f $INI ]] || { echo "falta $INI: ejecutá native/deps/build-deps.sh" >&2; exit 1; }
# Sin PKG_CONFIG_LIBDIR en el entorno: las dependencias de Android las encuentra Meson por el
# pkg_config_libdir de prefix.ini, y así las herramientas del anfitrión (glib-compile-resources,
# que se busca con dependency(..., native: true)) salen del sistema y no del prefijo ARM64.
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

# Cuarto cross-file: OpenMP del NDK estático (si no, el binario pediría libomp.so).
mkdir -p "$ROOT/build"
SIRIL_INI="$ROOT/build/siril-android.ini"
cat > "$SIRIL_INI" <<INI
[built-in options]
c_link_args = common_link_args + ['-L' + pfx / 'lib', '-static-openmp']
cpp_link_args = common_link_args + ['-L' + pfx / 'lib', '-static-libstdc++', '-static-openmp']
INI

echo "== Configuración (registro: $LOG)"
rm -rf "$B"
# build/siril-src no es un repositorio: sin GIT_DIR, el "git show" de meson.build encuentra el
# de este proyecto y la versión saldría con nuestro commit en vez del de Siril (visto en C4b).
GIT_DIR=$(git -C "$ROOT/siril" rev-parse --absolute-git-dir) \
meson setup "$B" "$SRC" \
  --cross-file "$ROOT/native/cross/ndk-r27d.ini" \
  --cross-file "$ROOT/native/cross/android-arm64-v8a.ini" \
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
grep -E "^(ld\.lld|clang.*): error:" "$LOG" | sort | uniq -c | sort -rn >> "$ERR"
echo "  errores únicos: $(wc -l < "$ERR") (detalle: $ERR)"
cut -d: -f1 "$ERR" | grep -oE "^(src/)?[a-z_A-Z0-9-]+(/[a-z_A-Z0-9-]+)?" | sort | uniq -c | sort -rn | head -15
exit $RC
