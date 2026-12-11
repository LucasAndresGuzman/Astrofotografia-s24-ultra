# C2 · Primer intento de compilación de Siril para Android

`tools/build-siril-android.sh`: copia `siril/` a `build/siril-src`, aplica `native/patches/`
(`--fuzz=0`, se detiene si alguno no aplica), configura con los 3 cross-files + uno propio
(`-static-openmp`) y las opciones de `docs/configuracion-android.md`, y compila con
`ninja -k 0` resumiendo los errores en `build/siril-android-errores.txt`.

## Lista de errores clasificada

| # | Fase | Error | Causa | Solución |
|---|---|---|---|---|
| 1 | configuración | `Unsupported OS.` | meson.build no conoce `android` | parche **0004**: Android = Linux, sin `-lrt` |
| 2 | compilación (×2) | `siril_check_spcc_mirrors` no declarada (command.c, main-cli.c) | **fallo de Siril** en builds sin libcurl: la función solo existe con libcurl | parche **0005**: llamarla solo con `HAVE_LIBCURL` |
| 3 | herramienta | `glib-compile-resources: Exec format error` | se usaba la de GLib ARM64 del prefijo, porque el script exportaba `PKG_CONFIG_LIBDIR` y afectaba también a las búsquedas de herramientas del anfitrión | el script ya no exporta `PKG_CONFIG_LIBDIR` (prefix.ini basta) |
| — | aviso | `Static library 'log' not found` | liblog solo existe como `.so` en Android | ninguna: se enlaza la del sistema |

Más los 3 parches previstos en C1 (0001 gdk-pixbuf, 0002 backtrace, 0003 shm_open), que
aplicaron y funcionaron a la primera. 23 avisos del compilador, todos del código original
(VLA en C++, `fabsf` con double en librtprocess, uno en wcslib), no específicos de Android.

## Resultado: siril-cli enlaza para ARM64
Tercera ejecución: `ninja` termina con código 0 en 42 s.
- ELF64 AArch64, PIE, intérprete `/system/bin/linker64`, nota Android API 29 / NDK r27d,
  segmentos alineados a 16 KB.
- Solo depende de `libc.so`, `libm.so`, `libdl.so`, `liblog.so` del sistema: todo lo demás
  (GLib, OpenCV, cfitsio, LibRaw, cairo, pango, FFTW, OpenMP, libc++…) va dentro.
- 89 MB con símbolos, **28 MB sin ellos**.

Esto era el "Hecho cuando" de C5. Las etapas B y C1 hicieron el trabajo previsto para C3-C5
(funciones ausentes de bionic, etc.): lo que falta ya no se ve al compilar, solo al ejecutar.

## Riesgos que quedan para la ejecución (no se pueden ver aquí: no hay emulador)
- **Rutas**: `HOME`, `XDG_*`, `TMPDIR` no existen o no son escribibles (`HOME=/` en adb shell).
  El script de prueba debe fijarlos a `/data/local/tmp/siril` (C6 → nuevo C4).
- **Datos de Siril** (`share/siril`: scripts, catálogos, perfiles ICC) con `relocatable-bundle`:
  hay que empaquetarlos junto al binario.
- **Memoria y CPU** (`core/OS_utils.c`): usa `/proc/meminfo`, `sysinfo`, `sysconf`; deberían
  funcionar en Android, a comprobar en el teléfono.
- **FFTW**: la configuración eligió "pthreads con callback de OpenMP" en lugar de `fftw3f_omp`;
  funciona igual, revisar rendimiento en C8.
- **Tamaño**: 28 MB sin símbolos; se puede reducir con `-ffunction-sections`/`--gc-sections`
  (más adelante, al hacer `libsiril.so`).
