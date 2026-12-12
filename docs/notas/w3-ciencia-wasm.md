# W3 · Ciencia para wasm32: cfitsio, GSL y FFTW

Fecha: 2026-12-12. `native/deps/build-deps.sh -a wasm32 gsl cfitsio fftw3f`.

## Resultado (Hecho cuando: las tres en el prefijo y su prueba pasa en Node)

| Receta | Versión | Ajuste wasm32 | Prueba en Node |
|---|---|---|---|
| gsl | 2.8 | — | OK (ajuste lineal, ordenación y mediana) |
| cfitsio | 4.6.3 | `M_LIB=m`, `-Dg77Fortran` y parche `0001-wasm-maquina` | OK (prueba nueva, abajo) |
| fftw3f | 3.3.10 | sin NEON, `--enable-generic-simd128` + `-msimd128`, parche `0001-emscripten-sin-clock-sgi-cycle` | OK (FFT real 256 con `FFTW_MEASURE`) |

## cfitsio

- **libm**: `find_library(M_LIB m)` falla (en Emscripten libm va dentro de la libc) y CMake no
  genera. Se le pasa `-DM_LIB=m`.
- **cfortran.h**: decide la convención Fortran mirando `__linux__`, que Emscripten no define,
  y corta con `#error`. Se fija `-Dg77Fortran`, lo mismo que sale en Android. Siril no usa los
  envoltorios Fortran.
- **Orden de bytes**: `fitsio2.h` no conoce wasm y al abrir un archivo avisaba "Byteswapping is
  not being done correctly". Sin arreglo, los FITS se leerían con los bytes al revés. El parche
  `native/deps/patches/cfitsio/0001-wasm-maquina.patch` añade wasm (little endian; `long` de
  32 bits en wasm32 y de 64 en wasm64).
- **Prueba nueva** (receta base, vale para los dos destinos): crea un FITS en memoria
  (`fits_create_memfile`), escribe y relee una imagen float y otra de 16 bits sin signo,
  compara con `memcmp`, comprueba que el primer float (-3.25) está en big endian en el byte
  2880 (`C0 50 00 00`) y que la biblioteca es reentrante. La prueba anterior solo leía la
  versión: no habría detectado el fallo de orden de bytes.

`build-deps.sh` mete ahora en la huella de cada receta los parches de `patches/<receta>/`.

## FFTW: `FFTW_MEASURE` no terminaba

Con el primer intento, la prueba (plan con `FFTW_MEASURE`) estuvo 18 minutos al 100 % de CPU
en Node sin acabar. Causa: el `time.h` de Emscripten (musl) define `CLOCK_SGI_CYCLE`, así que
`kernel/cycle.h` tomaba la rama SGI/Irix como contador de ciclos (`configure`: "cycle counter
is available... yes"). Pero `clock_gettime(CLOCK_SGI_CYCLE)` no está soportado: el tiempo no
avanza y FFTW repite cada medición esperando a que pase el tiempo mínimo.

FFTW ya excluye Android de esa rama por lo mismo. El parche
`native/deps/patches/fftw3f/0001-emscripten-sin-clock-sgi-cycle.patch` añade
`!defined(__EMSCRIPTEN__)`. Ahora `configure` dice "No cycle counter" y la prueba termina en
0,04 s en Node (un plan 2D de 512×512 con `FFTW_MEASURE`: 0,01 s).

**Consecuencia**: sin contador de ciclos, FFTW no mide (`measure_execution_time` devuelve -1)
y `FFTW_MEASURE` planifica igual que `FFTW_ESTIMATE`. **En Android pasa lo mismo**: el
`config.log` de arm64 también dice "No cycle counter" (FFTW no usa `cntvct_el0` salvo con
`--enable-armv8-cntvct`). Los dos destinos se comportan igual y los resultados son correctos;
solo se pierde la optimización del plan. Siril planifica con `FFTW_MEASURE` en el registro por
desplazamiento (`src/registration/shift_methods.c`), y la deconvolución usa la estrategia de
sus preferencias.

Si algún día hace falta, se puede activar la medición: `--with-slow-timer` en wasm (mide con
`gettimeofday`, planificación lenta) y `--enable-armv8-cntvct` en Android. Queda como ajuste
de rendimiento para más adelante (W11 o etapa D), con medidas.

El parche no cambia el código de Android (la rama ya estaba excluida allí), pero cambia la
huella: fftw3f y cfitsio se recompilaron también para Android (abajo).

## Android

`build-deps.sh cfitsio fftw3f` (58 s) las recompila para arm64-v8a. Sus pruebas ARM64,
ejecutadas con qemu sobre el bionic de Android 15 (raíz de C4b), devuelven 0. La prueba nueva
de cfitsio confirma en el destino real que escribe y lee FITS correctamente.

## Pendiente para más adelante

- **Hilos**: FFTW se compila sin hilos ni OpenMP, y cfitsio y GSL con mutex simulados. Siril
  enlaza `fftw3f_omp` o `fftw3f_threads` si existen; en W7 se compila sin ellos y en W11 se
  recompila todo con `-pthread`.
- **wisdom de FFTW**: se puede guardar en OPFS para no volver a medir en cada sesión (W9).
