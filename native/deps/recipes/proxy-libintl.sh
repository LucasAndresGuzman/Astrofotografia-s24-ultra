# proxy-libintl: libintl mínima (gettext) que glib exige. Android no trae libintl;
# esta versión devuelve el texto original si no hay traducciones. Recomendada por GLib
# para Android y Windows. Se usa git porque las descargas "archive" de GitHub están
# bloqueadas en la red del entorno; el commit queda fijado y verificado.
VERSION=0.4
GIT_URL=https://github.com/frida/proxy-libintl
GIT_REF=0.4
GIT_COMMIT=c03e1a74b17fa7ec467e110130775409e4828a4c
BUILD=meson
TEST_PKG=intl
TEST_C='#include <libintl.h>
int main(void){ return gettext("hola")[0] == 0x68 ? 0 : 1; }'

# El proyecto no instala .pc; se genera uno para pkg-config (y para glib en B3).
recipe_post() {
  mkdir -p "$PREFIX/lib/pkgconfig"
  cat > "$PREFIX/lib/pkgconfig/intl.pc" <<PC
prefix=$PREFIX
libdir=\${prefix}/lib
includedir=\${prefix}/include

Name: intl
Description: proxy-libintl (gettext mínimo)
Version: $VERSION
Libs: -L\${libdir} -lintl
Cflags: -I\${includedir} -DG_INTL_STATIC_COMPILATION
PC
}
