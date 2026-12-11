# B8 · OpenCV 4.11.0

## Cambio respecto al plan: desde el código fuente, no el SDK oficial
El plan proponía el SDK oficial de OpenCV para Android. Se compiló desde el código fuente
con solo los módulos necesarios, porque:
- `imgcodecs` solo aparece en `siril/src/tests/` (nunca en el programa): no hace falta, y así
  OpenCV no trae sus propias libjpeg/libpng, que chocarían con las del prefijo al enlazar todo
  en un único `libsiril.so`;
- el SDK pesa ~250 MB (Java, todos los módulos, varias ABI);
- queda bajo el mismo sistema de recetas, con commit verificado.

## Receta
- git, etiqueta 4.11.0 → commit `31b0eeea…` (etiqueta anotada: `build-deps.sh` ahora
  resuelve siempre al commit con `^{commit}`).
- Módulos: core, imgproc, features2d, flann, calib3d, stitching. 168 s con 4 núcleos.
- NEON: intrínsecos de OpenCV + Carotene (`libtegra_hal.a`). Hilos POSIX como motor paralelo.
- Nada que descargue durante la compilación (IPP, ITT, KleidiCV, ADE, protobuf desactivados).
- Disposición estándar (`include/opencv4`, `lib`) en lugar de `sdk/native/...`.
- OpenCV no genera `.pc` en Android: la receta escribe `opencv4.pc` con el orden de enlace de
  `OpenCVModules.cmake` + libc++ estático + `liblog`.

## Comprobación ("Siril encuentra OpenCV en la configuración")
`tools/test-opencv.sh` configura `native/deps/tests/opencv-meson`, que repite **literalmente** la
comprobación de `siril/meson.build`, con los cross-files de Android:
- `opencv4` encontrado: 4.11.0;
- `HAVE_OPENCV_CORE`, `IMGPROC`, `CALIB3D`, `STITCHING`: todos sí.
Y enlaza un programa con homografía RANSAC, `estimateAffinePartial2D`, `warpPerspective` y un
`SphericalWarper`: ARM64, depende solo de libc, libm, libdl y liblog. 39 MB con símbolos,
5,2 MB sin ellos (se quitarán al empaquetar el APK).

## Corrección general: `prefer_static = true`
Al enlazar falló con símbolos de zlib y de liblog: Meson pide a pkg-config los flags dinámicos
y no incluía `Libs.private`. Como todo el prefijo es estático, el cross-file que genera
`build-deps.sh` lleva ahora `prefer_static = true`. Afecta también a Siril (cfitsio, LibRaw y
libtiff habrían fallado igual en C1). Las pruebas de A6 y de subproyectos siguen pasando.
