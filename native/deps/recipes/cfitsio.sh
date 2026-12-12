# CFITSIO: lectura y escritura de FITS, el formato central de Siril.
VERSION=4.6.3
URL="https://heasarc.gsfc.nasa.gov/FTP/software/fitsio/c/cfitsio-$VERSION.tar.gz"
# HEASARC no publica sumas: fijada en la primera descarga (2026-12-09).
SHA256=fad44fff274fdda5ffcc0c0fff3bc3c596362722b9292fc8944db91187813600
BUILD=cmake
# Sin curl (Siril no abre FITS por red), con pthreads (Siril lee con varios hilos),
# sin programas auxiliares ni pruebas. zlib viene de Android.
ARGS=(-DUSE_CURL=OFF -DUSE_PTHREADS=ON -DTESTS=OFF -DUTILS=OFF -DUSE_BZIP2=OFF)
# Prueba de datos: escribe float y enteros de 16 bits sin signo (BZERO 32768, como los de las
# cámaras), los relee y comprueba que en el archivo quedan en big endian (norma FITS). Así se
# detecta una configuración de máquina errónea en fitsio2.h (pasó en wasm32, W3).
TEST_C='#include <fitsio.h>
#include <string.h>
int main(void){ fitsfile *f; int st = 0; long ax[2] = {4, 4};
  float px[16], rd[16]; unsigned short u[16], ru[16];
  for (int i = 0; i < 16; i++) { px[i] = 1.5f * i - 3.25f; u[i] = (unsigned short)(4096 * i + 7); }
  void *mem = NULL; size_t tam = 0;
  fits_create_memfile(&f, &mem, &tam, 2880, realloc, &st);
  fits_create_img(f, FLOAT_IMG, 2, ax, &st);
  fits_write_img(f, TFLOAT, 1, 16, px, &st);
  fits_create_img(f, USHORT_IMG, 2, ax, &st);
  fits_write_img(f, TUSHORT, 1, 16, u, &st);
  fits_movabs_hdu(f, 1, NULL, &st);
  fits_read_img(f, TFLOAT, 1, 16, NULL, rd, NULL, &st);
  fits_movabs_hdu(f, 2, NULL, &st);
  fits_read_img(f, TUSHORT, 1, 16, NULL, ru, NULL, &st);
  fits_flush_file(f, &st);
  if (st || memcmp(px, rd, sizeof px) || memcmp(u, ru, sizeof u)) return 1;
  /* primer píxel float (-3.25 = 0xC0500000) al principio de los datos del HDU 1 */
  const unsigned char *d = (const unsigned char *)mem + 2880;
  if (!(d[0] == 0xC0 && d[1] == 0x50 && d[2] == 0 && d[3] == 0)) return 2;
  fits_close_file(f, &st);
  return (st == 0 && fits_is_reentrant()) ? 0 : 3; }'
TEST_LIBS="-lm"
