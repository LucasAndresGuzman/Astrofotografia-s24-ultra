# B6 · lcms2, yyjson e imágenes

| Receta | Versión | Sistema | Tiempo | Origen | Prueba |
|---|---|---|---|---|---|
| lcms2 | 2.16 | autotools | 7 s | GitHub (hecha en B1) | perfil sRGB |
| libjpeg-turbo | 3.1.0 | CMake | 5 s | GitHub (hecha en B1), NEON | compresor JPEG |
| yyjson | commit 9ddba00 | CMake | — | git, mismo commit que el submódulo de Siril | lee JSON |
| libpng | 1.6.47 | CMake | 3 s | SourceForge, NEON | estructura de escritura PNG |
| libtiff | 4.7.0 | CMake | 6 s | download.osgeo.org | códecs Deflate y JPEG presentes |

## Decisiones
- **yyjson como receta** (en vez del respaldo `cmake.subproject` de Siril): mismo commit que el
  submódulo, instala `yyjson.pc` y evita que Meson tenga que hacer compilación cruzada de un
  subproyecto CMake dentro de Siril.
- **libtiff mínima**: zlib + JPEG + PixarLog. Sin WebP, ZSTD, LZMA, JBIG, LERC ni libdeflate
  (los TIFF astronómicos usan sin compresión, LZW o Deflate). Sin herramientas ni C++.
- **zlib.pc del sistema**: `build-deps.sh` escribe `prefix/.../zlib.pc` describiendo la zlib de
  Android (versión leída de `zlib.h` del NDK) para que se resuelvan los `.pc` que la piden.

## Cambios de apoyo
- Fuentes git: ahora se trae solo `GIT_REF` con `git fetch --depth 1`, que puede ser una
  etiqueta o el propio commit (yyjson no tiene etiqueta en ese commit). proxy-libintl se volvió a
  traer con el método nuevo y pasa su prueba.
- Red: se añadió `download.osgeo.org` al entorno (descarga oficial de libtiff), aprobado por el
  usuario. libpng llega desde SourceForge sin cambios.

## Verificación de origen
libpng y libtiff: sumas fijadas en la primera descarga. libtiff publica `.sig`, pero la clave
de su responsable no está en ningún anillo accesible desde el entorno.
