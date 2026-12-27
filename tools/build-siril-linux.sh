#!/usr/bin/env bash
# Compila Siril sin interfaz (siril-cli) para Linux x86_64, como referencia (bloque A3).
# Uso: tools/build-siril-linux.sh [carpeta_build]   (por defecto build/siril-linux en el repositorio)
# Desde E10 compila la misma fuente que la app: siril/ con native/patches/ aplicados, copiada a
# build/siril-src-linux (con rsync --checksum: los archivos que no cambian conservan la fecha y
# ninja solo recompila lo tocado). Así la referencia y el motor wasm ejecutan
# el mismo código.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
B="${1:-$ROOT/build/siril-linux}"

# Dependencias del sistema (Ubuntu 24.04)
if ! pkg-config --exists cfitsio opencv4 gsl 2>/dev/null; then
  SUDO=""; command -v sudo >/dev/null && SUDO=sudo
  $SUDO apt-get update -qq
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq meson ninja-build pkg-config \
    libglib2.0-dev libcairo2-dev libpango1.0-dev libgdk-pixbuf-2.0-dev libgsl-dev liblcms2-dev \
    libfftw3-dev libcfitsio-dev libopencv-dev libraw-dev libtiff-dev libjpeg-dev libpng-dev \
    libexiv2-dev libcurl4-openssl-dev
fi
# Herramienta del anfitrión que necesita fontconfig al compilarse para Android (B11).
if ! command -v gperf >/dev/null; then
  SUDO=""; command -v sudo >/dev/null && SUDO=sudo
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq gperf || echo "AVISO: gperf no instalado"
fi
# rsync, para copiar la fuente parcheada sin tocar las fechas de lo que no cambia (E10)
if ! command -v rsync >/dev/null; then
  SUDO=""; command -v sudo >/dev/null && SUDO=sudo
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq rsync
fi

# Submódulos internos de Siril (librtprocess y yyjson)
git -C "$ROOT/siril" submodule update --init --depth 1 subprojects/librtprocess subprojects/yyjson

# Fuente parcheada (como tools/build-siril-wasm.sh)
SRC="$ROOT/build/siril-src-linux"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
tar -C "$ROOT/siril" --exclude=.git -cf - . | tar -C "$TMP" -xf -
for p in "$ROOT"/native/patches/[0-9]*.patch; do
  [[ -f $p ]] || continue
  patch -d "$TMP" -p1 --forward --fuzz=0 --quiet < "$p" || { echo "FALLA $(basename "$p") no aplica" >&2; exit 1; }
done
mkdir -p "$SRC"
rsync -a --checksum --delete "$TMP"/ "$SRC"/
# una carpeta de build configurada sobre siril/ (antes de E10) se rehace
if [ -f "$B/build.ninja" ] && ! grep -q "siril-src-linux" "$B/build.ninja"; then rm -rf "$B"; fi

# y con otra versión de Siril también: ninja reconfiguraría sin GIT_DIR y saldría nuestro commit (I4)
COMMIT=$(git -C "$ROOT/siril" rev-parse HEAD)
if [ -f "$B/build.ninja" ] && [ "$(cat "$B/siril-commit" 2>/dev/null)" != "$COMMIT" ]; then rm -rf "$B"; fi

if [ ! -f "$B/build.ninja" ]; then
  # sin GIT_DIR, el "git show" de meson.build daría la versión de este proyecto (ver build-siril-wasm.sh)
  GIT_DIR=$(git -C "$ROOT/siril" rev-parse --absolute-git-dir) \
  meson setup "$B" "$SRC" --buildtype=release \
    -Dgtk=false -Dlibjxl=false -Dlibheif=false -DlibXISF=false \
    -Dffms2=false -Dffmpeg=false -Dlibgit2=false -Dcriterion=false \
    -Drelocatable-bundle=yes
else
  # Igual que en Android: datos buscados en $APPDIR/usr/share/siril (C3)
  meson configure "$B" -Drelocatable-bundle=yes
fi
echo "$COMMIT" > "$B/siril-commit"
ninja -C "$B"
"$B/src/siril-cli" --version
