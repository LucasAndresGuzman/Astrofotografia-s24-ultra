# HarfBuzz: forma del texto (requisito de pango). Biblioteca C++ (libc++ estática del NDK).
VERSION=11.2.1
URL="https://github.com/harfbuzz/harfbuzz/releases/download/$VERSION/harfbuzz-$VERSION.tar.xz"
# Sin firma publicada: suma fijada en la primera descarga (2026-12-11).
SHA256=093714c8548a285094685f0bdc999e202d666b59eeb3df2ff921ab68b8336a49
BUILD=meson
DEPENDS=(freetype)
ARGS=(-Dfreetype=enabled -Dglib=disabled -Dgobject=disabled -Dcairo=disabled -Dchafa=disabled
      -Dicu=disabled -Dgraphite=disabled -Dgraphite2=disabled -Dintrospection=disabled
      -Dtests=disabled -Ddocs=disabled -Dutilities=disabled -Dbenchmark=disabled)
TEST_LIBS="-lc++_static -lc++abi"
TEST_C='#include <hb.h>
#include <hb-ft.h>
int main(void){ hb_buffer_t *b = hb_buffer_create();
  hb_buffer_add_utf8(b, "M42", -1, 0, -1); hb_buffer_guess_segment_properties(b);
  int ok = hb_buffer_get_length(b) == 3; hb_buffer_destroy(b); return ok ? 0 : 1; }'
