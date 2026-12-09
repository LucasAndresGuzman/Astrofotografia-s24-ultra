# libjpeg-turbo: JPEG con aceleración NEON.
VERSION=3.1.0
URL="https://github.com/libjpeg-turbo/libjpeg-turbo/releases/download/$VERSION/libjpeg-turbo-$VERSION.tar.gz"
SHA256=9564c72b1dfd1d6fe6274c5f95a8d989b59854575d4bbee44ade7bc17aa9bc93
BUILD=cmake
ARGS=(-DENABLE_SHARED=OFF -DENABLE_STATIC=ON -DWITH_TURBOJPEG=OFF -DWITH_SIMD=ON)
TEST_PKG=libjpeg
TEST_C='#include <stdio.h>
#include <jpeglib.h>
int main(void){ struct jpeg_compress_struct c; struct jpeg_error_mgr e;
  c.err = jpeg_std_error(&e); jpeg_create_compress(&c); jpeg_destroy_compress(&c); return 0; }'
