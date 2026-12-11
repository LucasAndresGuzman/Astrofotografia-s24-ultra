# Pango: composición de texto. Siril exige pango y pangocairo (títulos y ejes de sus gráficos).
VERSION=1.56.4
URL="https://download.gnome.org/sources/pango/1.56/pango-$VERSION.tar.xz"
# SHA-256 oficial (pango-1.56.4.sha256sum de download.gnome.org) comprobada.
SHA256=17065e2fcc5f5a5bdbffc884c956bfc7c451a96e8c4fb2f8ad837c6413cb5a01
BUILD=meson
DEPENDS=(glib fribidi harfbuzz fontconfig freetype cairo)
ARGS=(-Dfontconfig=enabled -Dfreetype=enabled -Dcairo=enabled -Dxft=disabled -Dlibthai=disabled
      -Dintrospection=disabled -Dsysprof=disabled -Ddocumentation=false -Dgtk_doc=false
      -Dman-pages=false -Dbuild-testsuite=false -Dbuild-examples=false)
TEST_PKG=pangocairo
TEST_LIBS="-lc++_static -lc++abi"
TEST_C="$(cat "$ROOT/native/deps/tests/pango-texto.c")"
