# B1 · Sistema de recetas

## Qué se hizo
`native/deps/build-deps.sh` + recetas en `native/deps/recipes/`. Por cada receta:
1. descarga a `native/deps/cache/` y verifica SHA-256 (si no coincide, borra la descarga y se detiene);
2. extrae limpio en `native/deps/src/` y aplica `native/deps/patches/<receta>/*.patch`;
3. compila con autotools, CMake (toolchain oficial del NDK) o Meson (los cross-files de A6
   + un tercero generado que apunta pkg-config al prefijo);
4. comprueba que todo `.a`/`.so` nuevo es AArch64 y, si la receta trae `TEST_C`, enlaza un
   programa de prueba usando `pkg-config --static` (así se verifica también el `.pc`);
5. deja un sello `prefix/arm64-v8a/.stamps/<receta>-<versión>-<hash de la receta>`: si la
   receta no cambia, la siguiente vez se salta. Cambiar la receta fuerza recompilar.

## Pruebas
| Receta | Sistema | Tiempo | Resultado |
|---|---|---|---|
| lcms2 2.16 | autotools | 7 s | instalada, `lcms2.pc`, prueba enlaza |
| libjpeg-turbo 3.1.0 | CMake | 5–7 s | instalada, NEON activado, `libjpeg.pc`, prueba enlaza |
| receta temporal (borrada) | Meson | 4 s | `DEPENDS=(lcms2)` compiló antes; Meson encontró lcms2 en el prefijo |

También: segunda ejecución → "ya instalada"; suma alterada → error y descarga borrada;
programas de prueba con segmentos alineados a 16 KB.

## Decisiones
- **Estáticas + -fPIC** por defecto: todo terminará dentro de `libsiril.so`. Android no admite
  bien `.so` con versión (`libfoo.so.2`) en el APK, y así no hay que empaquetar decenas de `.so`.
- Las sumas SHA-256 se calcularon al descargar desde GitHub (confianza en la primera descarga);
  quedan fijadas en las recetas, así que cualquier cambio posterior del archivo se detecta.
- lcms2 y libjpeg-turbo (previstas para B6) sirvieron de prueba y ya quedan listas.

## Errores corregidos durante el bloque
- `readelf | grep -q` con `pipefail` daba falsos fallos (SIGPIPE): se captura la salida antes.
- La variable `BUILD` de las recetas pisaba la carpeta de compilación: renombrada a `WORK`.
