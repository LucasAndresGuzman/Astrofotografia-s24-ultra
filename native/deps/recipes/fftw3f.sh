# FFTW 3, precisión simple (fftw3f): transformadas de Fourier para deconvolución,
# filtros y alineación. Siril solo usa la versión float (la doble está comentada en
# siril/src/algos/img_t/fftw_allocator.hpp), así que no se compila la doble.
VERSION=3.3.10
URL="https://www.fftw.org/fftw-$VERSION.tar.gz"
# MD5 oficial (fftw-3.3.10.tar.gz.md5sum) comprobado: 8ccbf6a5ea78a16dbc3e1306e234cc5c
SHA256=56c932549852cddcfafdab3820b0200c7742675be92179e59e6215b340e26467
BUILD=autotools
SRCDIR=fftw-$VERSION
# NEON (SIMD de ARM), hilos POSIX y OpenMP (Siril prefiere fftw3f_omp si usa OpenMP).
ARGS=(--enable-float --enable-neon --enable-threads --enable-openmp
      --disable-fortran --disable-doc)
TEST_LIBS="-lfftw3f_omp -lfftw3f_threads -fopenmp -static-openmp"
TEST_C='#include <fftw3.h>
int main(void){
  if (!fftwf_init_threads()) return 1;
  fftwf_plan_with_nthreads(4);
  float *in = fftwf_malloc(sizeof(float) * 256);
  fftwf_complex *out = fftwf_malloc(sizeof(fftwf_complex) * 129);
  for (int i = 0; i < 256; i++) in[i] = 1.0f;
  fftwf_plan p = fftwf_plan_dft_r2c_1d(256, in, out, FFTW_ESTIMATE);
  fftwf_execute(p);
  int ok = out[0][0] > 255.f && out[0][0] < 257.f;
  fftwf_destroy_plan(p); fftwf_free(in); fftwf_free(out); fftwf_cleanup_threads();
  return ok ? 0 : 2; }'
