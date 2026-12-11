# Configuración de Siril para Android

Resultado del bloque C1. Siril en el submódulo: `f33c0b2` (1.5.0 en desarrollo).

## Qué se compila
`siril/src/meson.build` produce, sin GTK:
- `siril_lib` (`libsiril.a`): todo el núcleo (core, algos, io, registration, stacking…).
- `siril_headless_lib`: `core/headless_stubs.c`, funciones vacías para lo que en la GUI pinta.
- `siril-cli`: `main-cli.c` + las dos anteriores. Es lo que se lleva al teléfono en la etapa C.
En la etapa D, `libsiril.a` se envolverá en `libsiril.so` con el puente JNI.

## Opciones de Meson para Android

```
-Dgtk=false                 sin interfaz GTK4 (la app tendrá la suya en Compose)
-Dopenmp=true               OpenMP del NDK, enlazado estático (ver abajo)
-Dlibraw=true -Dlibtiff=true -Dlibjpeg=true -Dlibpng=true    formatos (etapa B)
-Dexiv2=false               metadatos EXIF/XMP: se puede añadir más adelante
-Dlibcurl=false             acceso web (catálogos en línea, comprobación de versión)
-Dsqlite=false              caché de GAIA en línea (solo tiene sentido con libcurl)
-Dlibjxl=false -Dlibheif=false -DlibXISF=false               formatos poco usados
-Dffms2=false -Dffmpeg=false                                 vídeo (SER sí funciona: es propio de Siril)
-Dlibgit2=false             repositorio de scripts de Siril
-Dcriterion=false           pruebas unitarias
-Darch_native=false         (compilación cruzada)
-Drelocatable-bundle=yes    los datos (scripts, catálogos, …) van junto al binario
```
Se pasan junto con los cross-files: `ndk-r27d.ini`, `android-arm64-v8a.ini` y el
`prefix.ini` que genera `build-deps.sh` (con `prefer_static = true`).

**Pendiente para más adelante (etapa G o posterior):** libcurl + sqlite permitirían la
astrometría con catálogos en línea; exiv2, los metadatos. Requieren TLS (mbedTLS u OpenSSL).

## Estado de cada dependencia

| Dependencia | Estado | Cómo |
|---|---|---|
| glib, gio, gio-unix, gsl, lcms2, fftw3f (+omp), cfitsio, opencv4, libraw, libtiff, libjpeg, libpng, yyjson | ✅ | recetas de la etapa B |
| wcslib | ✅ | subproyecto de Siril, probado (B4) |
| kplot, healpix_cxx | ⏳ C2 | subproyectos Meson de Siril (`tools/test-subproyectos.sh`) |
| librtprocess, htmesh | ⏳ C2 | Siril los compila con `cmake.subproject`; si la compilación cruzada CMake-dentro-de-Meson falla, se harán recetas (como yyjson) |
| zlib, iconv, liblog | ✅ | sistema Android |
| OpenMP | ✅ | `libomp.a` del NDK; hace falta `-static-openmp` al enlazar (si no, pide `libomp.so`) |
| **cairo, pango, pangocairo** | ❌ → **B10, B11** | ver decisión 1 |
| **gdk-pixbuf** | ❌ → **parche 0001** | ver decisión 1 |

## Decisión 1 · cairo, pango y gdk-pixbuf (pendiente de A3)

Siril las exige con `required: true` aunque se compile sin GTK. Uso real fuera de la GUI:

- **cairo + pango**: `io/siril_plot.c` dibuja gráficos (curvas de luz, perfiles de corte,
  AAVSO, gráficos del módulo Python) a PNG/SVG. `kplot` (subproyecto) también necesita cairo.
  Lo usan `algos/photometry.c`, `core/cut.c`, `io/aavso_extended.c`,
  `io/siril_pythoncommands.c`… y `siril_plot.h` expone tipos de cairo y kplot.
- **gdk-pixbuf**: solo en los lectores de JPEG XL y XISF (desactivados) y en una línea
  comentada de `siril_plot.c`. **No se usa** en esta configuración.

**Decisión:**
- **cairo y pango se compilan para Android** (dos bloques nuevos, B10 y B11). Quitarlos
  obligaría a un parche que toque ~6 archivos y los tipos de `siril_plot.h`; se rompería con
  cada actualización de Siril y perdería funciones (curvas de luz en PNG). Las bibliotecas
  necesarias se compilan bien para Android (se usan en muchos ports): pixman, freetype,
  cairo; fribidi, harfbuzz, expat, fontconfig, pango. Coste estimado: +3-5 MB en el APK.
- **gdk-pixbuf se hace opcional con un parche pequeño** (0001), porque no se usa.
- Hosts nuevos que habrá que permitir en B10/B11: `cairographics.org` (pixman, cairo) y
  `www.freedesktop.org` (fontconfig). Pango llega desde download.gnome.org; harfbuzz, fribidi
  y expat desde GitHub; freetype desde SourceForge.
- En tiempo de ejecución, fontconfig necesitará un `fonts.conf` que apunte a `/system/fonts`
  (se incluirá en la app; etapa D).

## Parches previstos (`native/patches/`)

| Parche | Archivos | Motivo |
|---|---|---|
| 0001-gdk-pixbuf-opcional | `meson.build` | gdk-pixbuf `required: false`; solo la piden JXL/XISF (desactivados) |
| 0002-backtrace-android | `meson.build` o `core/signals.c` | `execinfo.h` existe en el NDK pero `backtrace()` solo desde API 33 (minSdk es 29): exigir `__ANDROID_API__ >= 33` |
| 0003-shm-android | `io/siril_pythonmodule.c` | Android no tiene `shm_open`/`shm_unlink` (y `memfd_create` es API 30). Los scripts Python no existirán en Android al principio: devolver error claro |
| 0004+ | según C2 | lo que aparezca al compilar (C3–C5): locales, rutas de `siril_app_dirs`, memoria y CPU en `OS_utils`… |

Revisado y sin problema en bionic (API 29): `sysinfo`, `mkfifo` (el modo `-p` de siril-cli
usa tuberías con nombre), `posix_spawn`, `iconv`.

## Cambios en el plan
- Etapa B gana **B10 (pixman, freetype, cairo)** y **B11 (fribidi, harfbuzz, expat,
  fontconfig, pango)** antes de C2.
- En C2 hay que añadir `-static-openmp` al enlace de Siril.
