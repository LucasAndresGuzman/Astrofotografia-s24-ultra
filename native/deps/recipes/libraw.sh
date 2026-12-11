# LibRaw: lectura de RAW de cámaras y DNG (incluidos los del Galaxy S24 Ultra).
# 0.21.x: la serie con la que se probó Siril en Linux (Ubuntu trae 0.21.2).
VERSION=0.21.5
URL="https://www.libraw.org/data/LibRaw-$VERSION.tar.gz"
# Sin firma publicada: suma fijada en la primera descarga (2026-12-11).
SHA256=a74a2e68303d3b9219f82318f935b28c5c4abd7f2c9f7dbf8faa4997c9038305
SRCDIR=LibRaw-$VERSION
BUILD=autotools
DEPENDS=(libjpeg-turbo lcms2)
# zlib: DNG con compresión deflate (Android). JPEG: DNG con pérdida. lcms2: perfiles.
# Sin OpenMP: solo acelera algunos revelados de LibRaw y Siril hace su propio debayer.
ARGS=(--enable-zlib --enable-jpeg --enable-lcms --disable-openmp --disable-jasper
      --disable-examples)
TEST_C="$(cat "$ROOT/native/deps/tests/libraw-dng.c")"

# libraw.pc no declara zlib y pide -lstdc++, que en Android es un esbozo vacío:
# el runtime C++ del NDK es libc++ (estático: libc++_static + libc++abi).
recipe_post() {
  local pc="$PREFIX/lib/pkgconfig/libraw.pc"
  sed -i -e 's/^Libs: \(.*\) -lstdc++$/Libs: \1 -lc++_static -lc++abi/' \
         -e 's/^Libs.private: \(.*\)$/Libs.private: \1 -lz -lm/' \
         -e 's/^Requires: lcms2$/Requires: lcms2 zlib/' "$pc"
  grep -q -- '-lc++_static' "$pc" || { echo "libraw.pc: no se pudo ajustar Libs"; return 1; }
}
