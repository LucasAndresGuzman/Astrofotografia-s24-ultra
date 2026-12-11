# Auditoría del prefijo Android

Prefijo: `native/deps/prefix/arm64-v8a` · NDK r27d · API 29

## Bibliotecas estáticas

| Biblioteca | Objetos | Tamaño | Arquitectura |
|---|---:|---:|---|
| `libcairo-script-interpreter.a` | 7 | 0.2 MB | AArch64 |
| `libcairo.a` | 126 | 2.1 MB | AArch64 |
| `libcfitsio.a` | 65 | 10.4 MB | AArch64 |
| `libexpat.a` | 3 | 1.0 MB | AArch64 |
| `libffi.a` | 8 | 0.1 MB | AArch64 |
| `libfftw3f.a` | 618 | 2.3 MB | AArch64 |
| `libfftw3f_omp.a` | 9 | 0.0 MB | AArch64 |
| `libfftw3f_threads.a` | 9 | 0.0 MB | AArch64 |
| `libfontconfig.a` | 28 | 0.5 MB | AArch64 |
| `libfreetype.a` | 41 | 1.0 MB | AArch64 |
| `libfribidi.a` | 18 | 0.1 MB | AArch64 |
| `libgio-2.0.a` | 239 | 5.5 MB | AArch64 |
| `libgirepository-2.0.a` | 54 | 0.8 MB | AArch64 |
| `libglib-2.0.a` | 106 | 2.6 MB | AArch64 |
| `libgmodule-2.0.a` | 2 | 0.0 MB | AArch64 |
| `libgobject-2.0.a` | 21 | 0.8 MB | AArch64 |
| `libgsl.a` | 638 | 5.6 MB | AArch64 |
| `libgslcblas.a` | 143 | 0.4 MB | AArch64 |
| `libgthread-2.0.a` | 1 | 0.0 MB | AArch64 |
| `libharfbuzz-subset.a` | 16 | 3.6 MB | AArch64 |
| `libharfbuzz.a` | 56 | 2.9 MB | AArch64 |
| `libintl.a` | 1 | 0.0 MB | AArch64 |
| `libjpeg.a` | 116 | 6.4 MB | AArch64 |
| `liblcms2.a` | 26 | 0.6 MB | AArch64 |
| `libopencv_calib3d.a` | 47 | 40.1 MB | AArch64 |
| `libopencv_core.a` | 92 | 43.8 MB | AArch64 |
| `libopencv_features2d.a` | 26 | 13.7 MB | AArch64 |
| `libopencv_flann.a` | 2 | 9.3 MB | AArch64 |
| `libopencv_imgproc.a` | 67 | 48.7 MB | AArch64 |
| `libopencv_stitching.a` | 13 | 10.9 MB | AArch64 |
| `libpango-1.0.a` | 33 | 0.8 MB | AArch64 |
| `libpangocairo-1.0.a` | 6 | 0.1 MB | AArch64 |
| `libpangoft2-1.0.a` | 11 | 0.2 MB | AArch64 |
| `libpcre2-8.a` | 28 | 0.4 MB | AArch64 |
| `libpcre2-posix.a` | 1 | 0.0 MB | AArch64 |
| `libpixman-1.a` | 35 | 0.9 MB | AArch64 |
| `libpng.a` | 18 | 1.9 MB | AArch64 |
| `libpng16.a` | 18 | 1.9 MB | AArch64 |
| `libraw.a` | 75 | 1.5 MB | AArch64 |
| `libraw_r.a` | 75 | 1.5 MB | AArch64 |
| `libtiff.a` | 43 | 3.3 MB | AArch64 |
| `libyyjson.a` | 1 | 2.0 MB | AArch64 |
| `opencv4/3rdparty/libcpufeatures.a` | 1 | 0.0 MB | AArch64 |
| `opencv4/3rdparty/libtegra_hal.a` | 51 | 11.1 MB | AArch64 |

44 bibliotecas, 239 MB en total (con símbolos de depuración).

## Símbolos sin resolver por paquete

Cada paquete se enlaza completo (`--whole-archive`) en una `.so` con `--no-undefined`,
junto con sus dependencias (`pkg-config --static`) y las bibliotecas de Android
(libc, libm, libdl, liblog, libz, libc++ y OpenMP estáticos).

| Paquete | Usa Siril | Resultado | .so completa |
|---|---|---|---:|
| `cairo` | sí | ✅ todo resuelto | 4.5 MB |
| `cairo-fc` | — | sin bibliotecas propias | — |
| `cairo-ft` | — | sin bibliotecas propias | — |
| `cairo-pdf` | — | sin bibliotecas propias | — |
| `cairo-png` | — | sin bibliotecas propias | — |
| `cairo-ps` | — | sin bibliotecas propias | — |
| `cairo-script` | — | sin bibliotecas propias | — |
| `cairo-script-interpreter` | sí | ✅ todo resuelto | 4.3 MB |
| `cairo-svg` | — | sin bibliotecas propias | — |
| `cfitsio` | sí | ✅ todo resuelto | 6.3 MB |
| `expat` | sí | ✅ todo resuelto | 0.6 MB |
| `fftw3f` | sí | ✅ todo resuelto | 1.3 MB |
| `fontconfig` | sí | ✅ todo resuelto | 1.7 MB |
| `freetype2` | sí | ✅ todo resuelto | 0.8 MB |
| `fribidi` | sí | ✅ todo resuelto | 0.1 MB |
| `gio-2.0` | sí | ✅ todo resuelto | 4.6 MB |
| `gio-unix-2.0` | — | sin bibliotecas propias | — |
| `girepository-2.0` | no | ✅ todo resuelto | 2.4 MB |
| `glib-2.0` | sí | ✅ todo resuelto | 1.8 MB |
| `gmodule-2.0` | — | sin bibliotecas propias | — |
| `gmodule-export-2.0` | — | sin bibliotecas propias | — |
| `gmodule-no-export-2.0` | no | ✅ todo resuelto | 1.1 MB |
| `gobject-2.0` | sí | ✅ todo resuelto | 2.1 MB |
| `gsl` | sí | ✅ todo resuelto | 3.4 MB |
| `gthread-2.0` | sí | ✅ todo resuelto | 1.0 MB |
| `harfbuzz` | sí | ✅ todo resuelto | 2.2 MB |
| `harfbuzz-subset` | sí | ✅ todo resuelto | 3.4 MB |
| `intl` | sí | ✅ todo resuelto | 0.0 MB |
| `lcms2` | sí | ✅ todo resuelto | 0.4 MB |
| `libffi` | sí | ✅ todo resuelto | 0.1 MB |
| `libjpeg` | sí | ✅ todo resuelto | 3.1 MB |
| `libpcre2-8` | sí | ✅ todo resuelto | 0.3 MB |
| `libpcre2-posix` | no | ✅ todo resuelto | 0.3 MB |
| `libpng` | sí | ✅ todo resuelto | 1.0 MB |
| `libpng16` | sí | ✅ todo resuelto | 1.0 MB |
| `libraw` | sí | ✅ todo resuelto | 4.0 MB |
| `libraw_r` | no | ✅ todo resuelto | 3.6 MB |
| `libtiff-4` | sí | ✅ todo resuelto | 4.8 MB |
| `opencv4` | sí | ✅ todo resuelto | 87.4 MB |
| `pango` | sí | ✅ todo resuelto | 4.8 MB |
| `pangocairo` | sí | ✅ todo resuelto | 8.2 MB |
| `pangofc` | — | sin bibliotecas propias | — |
| `pangoft2` | sí | ✅ todo resuelto | 5.8 MB |
| `pangoot` | — | sin bibliotecas propias | — |
| `pixman-1` | sí | ✅ todo resuelto | 0.8 MB |
| `yyjson` | sí | ✅ todo resuelto | 1.3 MB |
| `fftw3f_omp` | sí | ✅ todo resuelto | 2.2 MB |
| `fftw3f_threads` | sí | ✅ todo resuelto | 1.3 MB |

**Resultado: OK, sin símbolos pendientes**
