# libpng: lectura y escritura de PNG.
VERSION=1.6.47
URL="https://download.sourceforge.net/libpng/libpng-$VERSION.tar.xz"
# Sin firma publicada en SourceForge: suma fijada en la primera descarga (2026-12-11).
SHA256=b213cb381fbb1175327bd708a77aab708a05adde7b471bc267bd15ac99893631
BUILD=cmake
# NEON activado por defecto en arm64. zlib: la de Android.
ARGS=(-DPNG_SHARED=OFF -DPNG_STATIC=ON -DPNG_TESTS=OFF -DPNG_TOOLS=OFF -DPNG_FRAMEWORK=OFF)
TEST_PKG=libpng16
TEST_C='#include <png.h>
int main(void){ png_structp p = png_create_write_struct(PNG_LIBPNG_VER_STRING, 0, 0, 0);
  if (!p) return 1; png_infop i = png_create_info_struct(p);
  png_destroy_write_struct(&p, &i); return 0; }'
