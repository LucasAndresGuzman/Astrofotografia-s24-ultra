# Expat: lector XML (fontconfig lee su configuración en XML).
VERSION=2.7.1
URL="https://github.com/libexpat/libexpat/releases/download/R_${VERSION//./_}/expat-$VERSION.tar.xz"
# Hay firma .asc, pero la clave no está en un anillo accesible: suma fijada (2026-12-11).
SHA256=354552544b8f99012e5062f7d570ec77f14b412a3ff5c7d8d0dae62c0d217c30
BUILD=cmake
ARGS=(-DEXPAT_SHARED_LIBS=OFF -DEXPAT_BUILD_TOOLS=OFF -DEXPAT_BUILD_EXAMPLES=OFF
      -DEXPAT_BUILD_TESTS=OFF -DEXPAT_BUILD_DOCS=OFF -DEXPAT_BUILD_FUZZERS=OFF)
TEST_C='#include <expat.h>
int main(void){ XML_Parser p = XML_ParserCreate(NULL);
  int ok = XML_Parse(p, "<fontconfig/>", 13, 1) == XML_STATUS_OK; XML_ParserFree(p); return ok ? 0 : 1; }'
