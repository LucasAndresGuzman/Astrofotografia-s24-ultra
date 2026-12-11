# B5 · GSL y FFTW3

| Receta | Versión | Tiempo | Verificación del origen | Prueba |
|---|---|---|---|---|
| gsl | 2.8 | 61 s | firma GPG buena (Patrick Alken, 245FB74BAE05B3E9, gnu-keyring.gpg) | ajuste lineal, ordenación y mediana |
| fftw3f | 3.3.10 | 57 s | MD5 oficial de fftw.org coincide | FFT real de 256 puntos con 4 hilos |

## FFTW: solo precisión simple
El plan decía "simple y doble", pero Siril solo usa `fftwf_*` (11 archivos). La única llamada
de precisión doble está comentada en `src/algos/img_t/fftw_allocator.hpp`. Se ahorra una
compilación de ~1 min y espacio en el APK. Si Siril llegara a necesitarla, basta una receta
`fftw3` igual sin `--enable-float`.

Configuración (comprobada en `config.h`): `HAVE_NEON 1`, `HAVE_OPENMP 1`, `HAVE_THREADS 1`.
Instala `libfftw3f.a`, `libfftw3f_threads.a` y `libfftw3f_omp.a`. Siril, con OpenMP activo,
prueba primero `-lfftw3f_omp`.

## OpenMP en Android
El NDK trae `libomp.a` y `libomp.so`. Con `-fopenmp -static-openmp` el programa de prueba
solo depende de libc, libm y libdl del sistema: no hay que empaquetar `libomp.so`.
Al compilar Siril (C1) habrá que pasar `-static-openmp` en el enlace.

## Otros cambios
- `build-deps.sh`: nueva variable `TEST_LIBS` para añadir bibliotecas al programa de prueba.
