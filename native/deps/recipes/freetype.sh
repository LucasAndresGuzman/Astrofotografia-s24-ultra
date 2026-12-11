# FreeType: lectura y rasterizado de fuentes (texto de los gráficos de Siril vía cairo/pango).
VERSION=2.13.3
URL="https://download.sourceforge.net/freetype/freetype-$VERSION.tar.xz"
# Hay firma (.sig, clave E30674707856409FF1948010BE6C3AAC63AD8E3F) pero la clave no está
# en ningún anillo accesible desde el entorno: suma fijada en la primera descarga (2026-12-11).
SHA256=0550350666d427c74daeb85d5ac7bb353acba5f76956395995311a9c6f063289
BUILD=meson
# Sin harfbuzz (dependencia circular; pango usa harfbuzz por su cuenta), sin PNG/brotli/bzip2
# (fuentes de color y WOFF2, innecesarias). zlib del sistema para WOFF.
ARGS=(-Dharfbuzz=disabled -Dpng=disabled -Dbrotli=disabled -Dbzip2=disabled
      -Dzlib=system -Dtests=disabled)
TEST_PKG=freetype2
TEST_C='#include <ft2build.h>
#include FT_FREETYPE_H
int main(void){ FT_Library l; if (FT_Init_FreeType(&l)) return 1;
  FT_Int a, b, c; FT_Library_Version(l, &a, &b, &c); FT_Done_FreeType(l); return a == 2 ? 0 : 2; }'
