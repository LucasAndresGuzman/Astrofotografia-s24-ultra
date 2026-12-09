# CFITSIO: lectura y escritura de FITS, el formato central de Siril.
VERSION=4.6.3
URL="https://heasarc.gsfc.nasa.gov/FTP/software/fitsio/c/cfitsio-$VERSION.tar.gz"
# HEASARC no publica sumas: fijada en la primera descarga (2026-12-09).
SHA256=fad44fff274fdda5ffcc0c0fff3bc3c596362722b9292fc8944db91187813600
BUILD=cmake
# Sin curl (Siril no abre FITS por red), con pthreads (Siril lee con varios hilos),
# sin programas auxiliares ni pruebas. zlib viene de Android.
ARGS=(-DUSE_CURL=OFF -DUSE_PTHREADS=ON -DTESTS=OFF -DUTILS=OFF -DUSE_BZIP2=OFF)
TEST_C='#include <fitsio.h>
int main(void){ fitsfile *f; int st = 0; long ax[2] = {4, 4}; float px[16] = {0};
  fits_create_file(&f, "mem://", &st);
  fits_create_img(f, FLOAT_IMG, 2, ax, &st);
  fits_write_img(f, TFLOAT, 1, 16, px, &st);
  fits_close_file(f, &st);
  return (st == 0 && fits_is_reentrant()) ? 0 : 1; }'
