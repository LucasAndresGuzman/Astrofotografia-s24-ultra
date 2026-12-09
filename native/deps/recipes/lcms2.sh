# Little CMS: gestión de color (perfiles ICC). Siril la exige.
VERSION=2.16
URL="https://github.com/mm2/Little-CMS/releases/download/lcms2.$VERSION/lcms2-$VERSION.tar.gz"
SHA256=d873d34ad8b9b4cea010631f1a6228d2087475e4dc5e763eb81acc23d9d45a51
BUILD=autotools
ARGS=(--without-jpeg --without-tiff --without-zlib)
TEST_C='#include <lcms2.h>
int main(void){ cmsHPROFILE p = cmsCreate_sRGBProfile(); cmsCloseProfile(p); return 0; }'
