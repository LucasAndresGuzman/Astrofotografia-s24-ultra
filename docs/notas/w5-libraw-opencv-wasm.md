# W5 · LibRaw y OpenCV para wasm32

Fecha: 2026-12-12.

## Resultado (Hecho cuando: lee el DNG de prueba; Siril encontraría OpenCV)

| Prueba | wasm32 (Node) | Android ARM64 (qemu, bionic de Android 15) |
|---|---|---|
| LibRaw lee el DNG sintético de B7 (tamaño, patrón RGGB, negro, blanco, píxeles de control, suma) | OK, todo igual a lo esperado | OK, todo igual (primera vez que se ejecuta, antes solo se enlazaba) |
| Comprobación de OpenCV de `siril/meson.build` (opencv4 4.11.0, CORE, IMGPROC, CALIB3D, STITCHING) | OK | OK |
| Programa con homografía RANSAC, afín parcial, warpPerspective, SphericalWarper y **captura de una `cv::Exception`** | OK en Node (75 ms; .wasm de 2,2 MB) | OK con qemu |

Comandos: `native/deps/build-deps.sh -a wasm32 libraw opencv` y `tools/test-opencv.sh -a wasm32`
(sin `-a`, la versión Android). `tools/test-libraw.sh` sigue igual. La comparación del DNG pasó
a `tools/compara-libraw.py`, que usan las dos pruebas.

## Excepciones de C++ nativas de wasm (todo wasm32)

Comprobado con un programa mínimo: por defecto Emscripten compila con `-fignore-exceptions` y
un `throw` **aborta el programa**. LibRaw usa excepciones para sus errores de lectura (archivo
corto o dañado), y Siril captura las de OpenCV. Por eso todo el C++ de wasm32 se compila y
enlaza con **`-fwasm-exceptions`**: excepciones nativas de WebAssembly, sin coste si no se
lanzan. Funcionan en Node 22 y 24, Chrome 95+, Firefox 100+ y Safari 15.2+.

Consecuencias en cadena, resueltas:

- Con `-fwasm-exceptions` al enlazar, `setjmp`/`longjmp` (libpng, libjpeg, cfitsio...) pasan
  también al modo nativo de wasm. Todo el C debe compilarse con `-sSUPPORT_LONGJMP=wasm`; si
  no, falta `emscripten_longjmp` al enlazar. Va en C, C++ y enlace, para autotools, CMake y
  Meson.
- libffi añade `-fexceptions` en su `configure` (para que las excepciones atraviesen
  `ffi_call`). En Emscripten eso significa excepciones de JavaScript, que chocan con las de
  wasm. El ajuste wasm32 lo cambia por `-fwasm-exceptions`.
- Las banderas nuevas entran en la huella: se recompilaron las 15 recetas wasm32 (unos 10 min).

`build-deps.sh` separa ahora C y C++ por destino (`CXXFLAGS_BASE`, `CMAKE_CXXFLAGS`,
`MESON_CXX_EXTRA`, `MESON_LINK_EXTRA`). En Android son las de antes: ninguna huella cambió y
`prefix.ini` sale idéntico.

## LibRaw

- `recipes/wasm32/libraw.sh`: `libraw.pc` pide `-lstdc++`, que no existe en Emscripten. Se
  quita, porque em++ añade libc++ solo, y Siril enlaza con em++. **No** se pone `-lc++` en el
  `.pc`: con emcc a `-O0` (las comprobaciones de Meson) elige una variante de depuración de
  libc++abi que no enlaza (`__throw_exception_with_stack_trace`). Solo la prueba, que es C, lo
  nombra.
- Prueba con archivos: `build-deps.sh` admite `recipe_test_run` (solo wasm32) para pruebas
  propias. La de LibRaw genera el DNG con `tools/make-dng.py`, enlaza con `-sNODERAWFS=1`
  (acceso a los archivos de la máquina desde Node) y compara con `tools/compara-libraw.py`.

## OpenCV

- `recipes/wasm32/opencv.sh`: mismos módulos que en Android, con las opciones del script oficial
  de OpenCV para Emscripten (`platforms/js/build_js.py`): sin despacho por CPU
  (`CPU_BASELINE`/`CPU_DISPATCH` vacíos), sin PIC, sin trazas. Sin Carotene (es de ARM).
  **SIMD de wasm**: `-msimd128` + intrínsecos de OpenCV (`CV_WASM_SIMD 1`). Hilos: pthreads.
  zlib del prefijo. `.pc` propio, sin cpufeatures, libc++ estático ni liblog.
- `patches/wasm32/opencv/0001-includes.patch`: la libc++ de Emscripten (LLVM 24) ya no incluye
  cabeceras de forma indirecta. Faltaban `<exception>` en `core/src/system.cpp` (para
  `std::terminate`) y `<iterator>` en `calib3d/src/stereo_geom.cpp` (para
  `std::back_inserter`). Se encontraron todos los errores en una pasada con `ninja -k 0`.
- 152 s de compilación.

## Para W7 (Siril)

- Siril debe compilarse con las mismas banderas: las toma de `prefix.ini` de wasm32.
- Enlazar con em++ (Meson lo hace si hay fuentes C++).
- Para leer archivos en Node en las pruebas de referencia (W8), `-sNODERAWFS=1`. En el
  navegador será OPFS/WORKERFS (W9).
