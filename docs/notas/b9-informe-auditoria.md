# Auditoría del prefijo Android

Prefijo: `native/deps/prefix/arm64-v8a` · NDK r27d · API 29

## Bibliotecas estáticas

| Biblioteca | Objetos | Tamaño | Arquitectura |
|---|---:|---:|---|
| `libcfitsio.a` | 65 | 10.4 MB | AArch64 |
| `libffi.a` | 8 | 0.1 MB | AArch64 |
| `libfftw3f.a` | 618 | 2.3 MB | AArch64 |
| `libfftw3f_omp.a` | 9 | 0.0 MB | AArch64 |
| `libfftw3f_threads.a` | 9 | 0.0 MB | AArch64 |
| `libgio-2.0.a` | 239 | 5.5 MB | AArch64 |
| `libgirepository-2.0.a` | 54 | 0.8 MB | AArch64 |
| `libglib-2.0.a` | 106 | 2.6 MB | AArch64 |
| `libgmodule-2.0.a` | 2 | 0.0 MB | AArch64 |
| `libgobject-2.0.a` | 21 | 0.8 MB | AArch64 |
| `libgsl.a` | 638 | 5.6 MB | AArch64 |
| `libgslcblas.a` | 143 | 0.4 MB | AArch64 |
| `libgthread-2.0.a` | 1 | 0.0 MB | AArch64 |
| `libintl.a` | 1 | 0.0 MB | AArch64 |
| `libjpeg.a` | 116 | 6.4 MB | AArch64 |
| `liblcms2.a` | 26 | 0.6 MB | AArch64 |
| `libopencv_calib3d.a` | 47 | 40.1 MB | AArch64 |
| `libopencv_core.a` | 92 | 43.8 MB | AArch64 |
| `libopencv_features2d.a` | 26 | 13.7 MB | AArch64 |
| `libopencv_flann.a` | 2 | 9.3 MB | AArch64 |
| `libopencv_imgproc.a` | 67 | 48.7 MB | AArch64 |
| `libopencv_stitching.a` | 13 | 10.9 MB | AArch64 |
| `libpcre2-8.a` | 28 | 0.4 MB | AArch64 |
| `libpcre2-posix.a` | 1 | 0.0 MB | AArch64 |
| `libpng.a` | 18 | 1.9 MB | AArch64 |
| `libpng16.a` | 18 | 1.9 MB | AArch64 |
| `libraw.a` | 75 | 1.5 MB | AArch64 |
| `libraw_r.a` | 75 | 1.5 MB | AArch64 |
| `libtiff.a` | 43 | 3.3 MB | AArch64 |
| `libyyjson.a` | 1 | 2.0 MB | AArch64 |
| `opencv4/3rdparty/libcpufeatures.a` | 1 | 0.0 MB | AArch64 |
| `opencv4/3rdparty/libtegra_hal.a` | 51 | 11.1 MB | AArch64 |

32 bibliotecas, 226 MB en total (con símbolos de depuración).

## Símbolos sin resolver por paquete

Cada paquete se enlaza completo (`--whole-archive`) en una `.so` con `--no-undefined`,
junto con sus dependencias (`pkg-config --static`) y las bibliotecas de Android
(libc, libm, libdl, liblog, libz, libc++ y OpenMP estáticos).

| Paquete | Usa Siril | Resultado | .so completa |
|---|---|---|---:|
| `cfitsio` | sí | ✅ todo resuelto | 6.3 MB |
| `fftw3f` | sí | ✅ todo resuelto | 1.3 MB |
| `gio-2.0` | sí | ✅ todo resuelto | 4.8 MB |
| `gio-unix-2.0` | sí | ✅ todo resuelto | 4.8 MB |
| `girepository-2.0` | no | ✅ todo resuelto | 5.1 MB |
| `glib-2.0` | sí | ✅ todo resuelto | 1.9 MB |
| `gmodule-2.0` | sí | ✅ todo resuelto | 1.9 MB |
| `gmodule-export-2.0` | no | ✅ todo resuelto | 1.9 MB |
| `gmodule-no-export-2.0` | no | ✅ todo resuelto | 1.9 MB |
| `gobject-2.0` | sí | ✅ todo resuelto | 2.4 MB |
| `gsl` | sí | ✅ todo resuelto | 3.5 MB |
| `gthread-2.0` | sí | ✅ todo resuelto | 1.9 MB |
| `intl` | sí | ✅ todo resuelto | 0.0 MB |
| `lcms2` | sí | ✅ todo resuelto | 0.4 MB |
| `libffi` | sí | ✅ todo resuelto | 0.1 MB |
| `libjpeg` | sí | ✅ todo resuelto | 3.1 MB |
| `libpcre2-8` | sí | ✅ todo resuelto | 0.3 MB |
| `libpcre2-posix` | no | ✅ todo resuelto | 0.3 MB |
| `libpng` | sí | ✅ todo resuelto | 1.0 MB |
| `libpng16` | sí | ✅ todo resuelto | 1.0 MB |
| `libraw` | sí | ✅ todo resuelto | 4.1 MB |
| `libraw_r` | no | ✅ todo resuelto | 3.7 MB |
| `libtiff-4` | sí | ✅ todo resuelto | 4.8 MB |
| `opencv4` | sí | ✅ todo resuelto | 87.4 MB |
| `yyjson` | sí | ✅ todo resuelto | 1.3 MB |
| `fftw3f_omp` | sí | ✅ todo resuelto | 2.2 MB |
| `fftw3f_threads` | sí | ✅ todo resuelto | 1.3 MB |

**Resultado: OK, sin símbolos pendientes**
