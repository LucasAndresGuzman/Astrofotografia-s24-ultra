# Ajuste wasm32: find_library(M_LIB m) no encuentra libm (en Emscripten va dentro de la
# libc) y CMake se niega a generar; se le da "m" directamente (-lm es válido con emcc).
# Hilos: se compila con USE_PTHREADS como en Android; sin -pthread, Emscripten pone versiones
# simuladas de los mutex (un solo hilo). En W11 se recompila con hilos reales.
ARGS+=(-DM_LIB=m)
# Envoltorios Fortran (f77_wrap*.c): cfortran.h detecta "gcc en Linux" por __linux__, que
# Emscripten no define. Se fija la misma convención que en Android (Siril no los usa).
ARGS+=(-DCMAKE_C_FLAGS=-Dg77Fortran)
