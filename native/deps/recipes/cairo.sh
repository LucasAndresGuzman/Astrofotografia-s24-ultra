# cairo: dibujo 2D. Siril lo exige para sus gráficos (io/siril_plot.c) y para kplot.
VERSION=1.18.4
URL="https://cairographics.org/releases/cairo-$VERSION.tar.xz"
# SHA-256 oficial (cairo-1.18.4.tar.xz.sha256sum) comprobada.
SHA256=445ed8208a6e4823de1226a74ca319d3600e83f6369f99b14265006599c32ccb
BUILD=meson
DEPENDS=(pixman freetype fontconfig libpng)
# Superficies imagen/PNG/SVG/PDF; fuentes con FreeType + fontconfig (pangocairo lo exige).
# Nada de X11, Quartz, DirectWrite, GLib (cairo-gobject) ni herramientas.
ARGS=(-Dfreetype=enabled -Dfontconfig=enabled -Dpng=enabled -Dzlib=enabled
      -Dxlib=disabled -Dxcb=disabled -Dxlib-xcb=disabled -Dquartz=disabled -Ddwrite=disabled
      -Dtee=disabled -Dglib=disabled -Dspectre=disabled -Dlzo=disabled -Dsymbol-lookup=disabled
      -Dgtk2-utils=disabled -Dtests=disabled -Dgtk_doc=false)
TEST_C="$(cat "$ROOT/native/deps/tests/cairo-png.c")"
