# Ajuste wasm32: sin NEON (es de ARM). Hilos con pthreads (libfftw3f_threads, W11); sin la
# variante OpenMP: Siril usa la de pthreads con su callback de OpenMP.
# SIMD: el "generic-simd128" de FFTW usa vectores de GCC/clang, que con -msimd128 se traducen
# al SIMD de WebAssembly (Chrome 91+, Firefox 89+, Safari 16.4+).
ARGS=(--enable-float --enable-generic-simd128 --enable-threads --disable-fortran --disable-doc)
CFLAGS_EXTRA="-msimd128"
TEST_LIBS=""
TEST_C='#include <fftw3.h>
#include <math.h>
int main(void){
  float *in = fftwf_malloc(sizeof(float) * 256);
  fftwf_complex *out = fftwf_malloc(sizeof(fftwf_complex) * 129);
  for (int i = 0; i < 256; i++) in[i] = 1.0f + cosf(2 * 3.14159265f * 5 * i / 256);
  fftwf_plan p = fftwf_plan_dft_r2c_1d(256, in, out, FFTW_MEASURE);
  for (int i = 0; i < 256; i++) in[i] = 1.0f + cosf(2 * 3.14159265f * 5 * i / 256);
  fftwf_execute(p);
  /* continua 256 en el bin 0 y 128 en el bin 5 (coseno de frecuencia 5); el resto ~0 */
  int ok = fabsf(out[0][0] - 256.f) < 1e-3f && fabsf(out[5][0] - 128.f) < 1e-3f
           && fabsf(out[7][0]) < 1e-3f;
  fftwf_destroy_plan(p); fftwf_free(in); fftwf_free(out);
  return ok ? 0 : 2; }'
