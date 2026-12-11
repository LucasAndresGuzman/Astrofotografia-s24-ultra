#!/usr/bin/env bash
# Compila Siril sin interfaz (siril-cli) para Linux x86_64, como referencia (bloque A3).
# Uso: tools/build-siril-linux.sh [carpeta_build]   (por defecto build/siril-linux en el repositorio)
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

# Submódulos internos de Siril (librtprocess y yyjson)
git -C "$ROOT/siril" submodule update --init --depth 1 subprojects/librtprocess subprojects/yyjson

if [ ! -f "$B/build.ninja" ]; then
  meson setup "$B" "$ROOT/siril" --buildtype=release \
    -Dgtk=false -Dlibjxl=false -Dlibheif=false -DlibXISF=false \
    -Dffms2=false -Dffmpeg=false -Dlibgit2=false -Dcriterion=false \
    -Drelocatable-bundle=yes
else
  # Igual que en Android: datos buscados en $APPDIR/usr/share/siril (C3)
  meson configure "$B" -Drelocatable-bundle=yes
fi
ninja -C "$B"
"$B/src/siril-cli" --version
