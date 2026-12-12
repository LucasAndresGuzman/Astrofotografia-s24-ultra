# zlib: compresión (PNG, TIFF, FITS comprimidos). Solo para wasm32: en Android se usa la del
# sistema (NDK). Emscripten tiene su propio "port", pero su descarga (archivo de etiqueta de
# GitHub) la rechaza la red de la nube; se usa el tarball de la página de releases.
VERSION=1.3.1
URL="https://github.com/madler/zlib/releases/download/v$VERSION/zlib-$VERSION.tar.gz"
# Suma publicada para zlib 1.3.1 (la misma que lista zlib.net); firma .asc disponible.
SHA256=9a93b2b7dfdac77ceba5a558a580e74667dd6fede4585b91eefb60f03b72df23
BUILD=cmake
ARGS=(-DZLIB_BUILD_EXAMPLES=OFF)
recipe_post() {
  # zlib 1.3.1 instala siempre también la biblioteca compartida: solo se quiere la estática
  rm -f "$PREFIX"/lib/libz.so* "$PREFIX"/lib/libz.js "$PREFIX"/lib/libz.wasm
}
TEST_C='#include <zlib.h>
#include <string.h>
int main(void){ const char *t = "M42 M42 M42 M42 M42 M42 M42 M42"; unsigned char c[128], d[128];
  uLongf lc = sizeof c, ld = sizeof d;
  if (compress(c, &lc, (const Bytef *)t, strlen(t) + 1) != Z_OK) return 1;
  if (uncompress(d, &ld, c, lc) != Z_OK) return 2;
  return strcmp((char *)d, t) ? 3 : 0; }'
