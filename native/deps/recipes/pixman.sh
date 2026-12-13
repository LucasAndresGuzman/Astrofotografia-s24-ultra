# pixman: rasterización de bajo nivel que usa cairo.
VERSION=0.46.4
URL="https://cairographics.org/releases/pixman-$VERSION.tar.xz"
# SHA-512 oficial (pixman-0.46.4.tar.xz.sha512) comprobada; aquí, su SHA-256.
SHA256=a098c33924754ad43f981b740f6d576c70f9ed1006e12221b1845431ebce1239
BUILD=meson
# a64-neon: rutas optimizadas para ARM64. Sin OpenMP, pruebas, demos ni GTK.
ARGS=(-Da64-neon=enabled -Dneon=disabled -Darm-simd=disabled -Dopenmp=disabled
      -Dtests=disabled -Ddemos=disabled -Dgtk=disabled -Dlibpng=disabled)
TEST_PKG=pixman-1
TEST_C='#include <stddef.h>
#include <pixman.h>
int main(void){ pixman_image_t *i = pixman_image_create_bits(PIXMAN_a8r8g8b8, 16, 16, NULL, 0);
  pixman_color_t c = {0xffff, 0, 0, 0xffff}; pixman_image_t *s = pixman_image_create_solid_fill(&c);
  pixman_image_composite32(PIXMAN_OP_SRC, s, NULL, i, 0, 0, 0, 0, 0, 0, 16, 16);
  int ok = (pixman_image_get_data(i)[0] == 0xffff0000u);
  pixman_image_unref(s); pixman_image_unref(i); return ok ? 0 : 1; }'
