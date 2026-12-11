# libtiff: TIFF de 8, 16 y 32 bits (formato de intercambio habitual en astrofotografía).
VERSION=4.7.0
URL="https://download.osgeo.org/libtiff/tiff-$VERSION.tar.xz"
# Hay firma (.sig), pero la clave del responsable no está en un anillo accesible desde aquí:
# suma fijada en la primera descarga (2026-12-11).
SHA256=273a0a73b1f0bed640afee4a5df0337357ced5b53d3d5d1c405b936501f71017
SRCDIR=tiff-$VERSION
BUILD=cmake
DEPENDS=(libjpeg-turbo)
# Solo zlib (Android) y JPEG; sin códecs exóticos, herramientas, pruebas ni C++.
ARGS=(-Dtiff-tools=OFF -Dtiff-tests=OFF -Dtiff-contrib=OFF -Dtiff-docs=OFF -Dcxx=OFF
      -Dzlib=ON -Djpeg=ON -Dold-jpeg=OFF -Dwebp=OFF -Dzstd=OFF -Dlzma=OFF -Djbig=OFF
      -Dlerc=OFF -Dlibdeflate=OFF -Dpixarlog=ON)
TEST_PKG=libtiff-4
TEST_C='#include <tiffio.h>
int main(void){ return TIFFGetVersion() != 0 && TIFFIsCODECConfigured(COMPRESSION_ADOBE_DEFLATE)
  && TIFFIsCODECConfigured(COMPRESSION_JPEG) ? 0 : 1; }'
