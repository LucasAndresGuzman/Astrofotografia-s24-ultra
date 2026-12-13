# Fontconfig: búsqueda de fuentes (pango la necesita). En Android, las fuentes del sistema
# están en /system/fonts. La configuración (fonts.conf) y la caché se fijarán en tiempo de
# ejecución con FONTCONFIG_FILE / FONTCONFIG_PATH desde la app (etapa D).
VERSION=2.15.0
URL="https://www.freedesktop.org/software/fontconfig/release/fontconfig-$VERSION.tar.xz"
# 2.15.0 y no 2.16: la 2.16 exige Meson >= 1.6 y el sistema trae 1.3.2; pango pide >= 2.15.
# No hay .sha256sum publicado para 2.15.0: suma fijada en la primera descarga (2026-12-11).
SHA256=63a0658d0e06e0fa886106452b58ef04f21f58202ea02a94c39de0d3335d7c0e
BUILD=meson
DEPENDS=(freetype expat)
ARGS=(-Ddefault-fonts-dirs=/system/fonts -Dcache-build=disabled
      -Dtools=disabled -Dtests=disabled -Ddoc=disabled -Dnls=disabled -Diconv=disabled)
TEST_C='#include <stddef.h>
#include <fontconfig/fontconfig.h>
int main(void){ FcPattern *p = FcNameParse((const FcChar8 *)"Sans:bold");
  int ok = p != NULL; FcPatternDestroy(p); return ok && FcGetVersion() >= 21500 ? 0 : 1; }'
