# Progreso

Cada bloque de trabajo dura unos 30 minutos y termina con commit y push.
Al empezar un bloque, leer este archivo y continuar por el primer bloque pendiente.

Leyenda: ✅ hecho · 🔄 en curso · ⏳ pendiente · 👤 necesita al usuario

## Etapa A · Entorno y referencia

| Bloque | Estado | Fecha | Notas |
|---|---|---|---|
| A1 Repositorio y estructura | ✅ | 2026-12-08 | Estructura, licencia GPL-3, Siril como submódulo en `f33c0b2` (rama de desarrollo 1.5.0) |
| A2 Acceso de red y SDK Android | ✅ | 2026-12-08 | `tools/setup-android-sdk.sh`: NDK r27d (27.3.13750724), plataforma 35, build-tools 35, CMake 3.31.6, adb. Clang compila ELF AArch64 para Android 29 |
| A3 Siril nativo en Linux | ✅ | 2026-12-08 | `tools/build-siril-linux.sh`; siril-cli 1.5.0-f33c0b2 compila en 44 s. Ver `docs/notas/a3-siril-linux.md` |
| A4 Datos de prueba y referencia | ✅ | 2026-12-08 | `tools/run-reference.sh`: mejora ×6,35, 20/20 alineadas, error 0,006° / 0,19 px. Ver `docs/notas/a4-referencia.md` |
| A5 Guardar el entorno | ✅ | 2026-12-09 | Script de preparación en el entorno de la nube + GitHub Actions con la prueba de referencia. Ver `docs/notas/a5-entorno.md` |
| A6 Toolchain Meson para Android | ✅ | 2026-12-09 | Cross-file arm64-v8a API 29; `tools/test-cross.sh` verifica ELF AArch64, nota API 29 y páginas de 16 KB. Ver `docs/notas/a6-cross.md` |

## Etapa B · Dependencias para Android

| Bloque | Estado | Fecha | Notas |
|---|---|---|---|
| B1 Sistema de recetas | ✅ | 2026-12-09 | `native/deps/build-deps.sh`: descarga verificada, caché, autotools/CMake/Meson, prueba de enlace. Ver `docs/notas/b1-recetas.md` |
| B2 libffi, pcre2 y proxy-libintl | ✅ | 2026-12-09 | Las tres en el prefijo con `.pc` y prueba de enlace; fuentes git con commit verificado. Ver `docs/notas/b2-requisitos-glib.md` |
| B3 glib-2.0 ⚠️ | ✅ | 2026-12-09 | GLib 2.82.5 sin parches en 31 s; glib, gobject, gio y gio-unix enlazan. Ver `docs/notas/b3-glib.md` |
| B4 cfitsio y wcslib | ✅ | 2026-12-09 | cfitsio 4.6.3 con hilos (receta); wcslib 8.2.0 = copia de Siril, probada con `tools/test-subproyectos.sh`. Ver `docs/notas/b4-fits-wcs.md` |
| B5 GSL y FFTW3 | ✅ | 2026-12-11 | GSL 2.8 (firma GPG verificada) y FFTW 3.3.10 float con NEON, hilos y OpenMP estático. Ver `docs/notas/b5-gsl-fftw.md` |
| B6 lcms2, yyjson e imágenes | ✅ | 2026-12-11 | yyjson (commit del submódulo), libpng 1.6.47 y libtiff 4.7.0 + lcms2/libjpeg-turbo de B1. Ver `docs/notas/b6-imagenes.md` |
| B7 LibRaw | ✅ | 2026-12-11 | LibRaw 0.21.5; `tools/test-libraw.sh` lee un DNG sintético y coincide en todo (tamaño, Bayer, niveles, suma). Ver `docs/notas/b7-libraw.md` |
| B8 OpenCV ⚠️ | ✅ | 2026-12-11 | OpenCV 4.11.0 desde fuente (6 módulos, NEON); la comprobación de OpenCV de Siril pasa con `tools/test-opencv.sh`. Ver `docs/notas/b8-opencv.md` |
| B9 Auditoría del prefijo | ✅ | 2026-12-11 | `tools/auditar-prefijo.py`: 32 bibliotecas AArch64, 27 paquetes sin símbolos pendientes. Ver `docs/notas/b9-auditoria.md` |
| B10 pixman, freetype y cairo | ✅ | 2026-12-11 | cairo 1.18.4 dibuja PNG y SVG (`tools/test-cairo.sh`); kplot enlaza. Ver `docs/notas/b10-cairo.md` |
| B11 fribidi, harfbuzz, expat, fontconfig y pango | ✅ | 2026-12-11 | pango 1.56.4 + pangocairo con cairo/fontconfig; auditoría: 44 bibliotecas sin símbolos pendientes. Ver `docs/notas/b11-pango.md` |

## Etapa C · siril-cli en el teléfono

| Bloque | Estado | Fecha | Notas |
|---|---|---|---|
| C1 Opciones de compilación | ✅ | 2026-12-11 | `docs/configuracion-android.md`: opciones de Meson, estado de dependencias, 3 parches previstos; cairo/pango se compilan (B10, B11), gdk-pixbuf con parche. |
| C2 Primer intento de compilación ⚠️ | ✅ | 2026-12-11 | 3 errores (1 de configuración, 1 de Siril sin libcurl, 1 de herramienta) → parches 0004, 0005 y arreglo del script. **siril-cli enlaza para ARM64** (28 MB sin símbolos). Ver `docs/notas/c2-compilacion.md` |
| C3 Revisión para la ejecución | ✅ | 2026-12-11 | Sin parches nuevos: todo con variables de entorno (`native/runtime/siril-env.sh`: APPDIR, HOME, XDG_*, TMPDIR, FONTCONFIG_FILE). `tools/test-entorno.sh` (mksh + strace, con control negativo) todo OK. Riesgo anotado: `mem_ratio` 0,9 → `setmem 0.5` en la prueba. Ver `docs/notas/c3-ejecucion.md` |
| C4 Paquete de prueba | ✅ | 2026-12-12 | `tools/build-paquete.sh` → `siril-android-arm64.tar.gz` (13 MB). readelf OK en los dos binarios (AArch64, linker64, solo bibliotecas del sistema, 16 KB, API 29). Las 20 tomas se generan en el teléfono (`generar-tomas.c`). `probar.sh`: 4 pruebas, 21 comprobaciones; autoprueba con binarios de Linux 21/21 y 5/5 métricas. Ver `docs/notas/c4-paquete.md` |
| C4b Prueba con qemu-user | ✅ | 2026-12-12 | `tools/test-qemu.sh`: imagen oficial de Android 15 (API 35) → linker64, bionic, mksh, toybox y awk reales; **29/29** y métricas idénticas a Linux. 3 fallos que habrían salido en el Galaxy o la app: ondículas con rutas largas (parche **0006**, fallo de Siril), fuentes fuera del paquete (`XDG_DATA_DIRS`) y gráfico roto sin detectar (comprobación nueva; la causa concreta era de qemu). Versión corregida (`f33c0b2`). Ver `docs/notas/c4b-qemu.md` |
| C5 Prueba en tu Galaxy 👤 | ⏳ | | (antes C7) |
| C6 Correcciones del dispositivo | ⏳ | | (antes C8) |

## Etapa W · Versión HTML (WebAssembly), antes de C5

Decisiones del 2026-12-12: versión HTML ahora; una sola interfaz HTML para la web y la app.

| Bloque | Estado | Fecha | Notas |
|---|---|---|---|
| W1 Emscripten y cross-file | ✅ | 2026-12-12 | emsdk 7.0.5, `native/cross/wasm32-emscripten.ini`, `tools/test-cross-wasm.sh`: el mismo programa da resultados idénticos en Node y en Chromium 158. Sondeos: OpenMP compila; wasm64 reserva 5 GB en Chromium. Ver `docs/notas/w1-emscripten.md` |
| W2 Recetas para wasm32 | ✅ | 2026-12-12 | `build-deps.sh -a wasm32` (ajustes por destino en `recipes/wasm32/`): zlib (receta nueva), libpng, libjpeg-turbo (sin SIMD), libtiff, lcms2 y yyjson; cada prueba se **ejecuta** en Node. Encontrado un fallo en la prueba de yyjson (longitud incluía el nulo), corregido también para Android. Ver `docs/notas/w2-recetas-wasm.md` |
| W3 cfitsio, GSL y FFTW | ✅ | 2026-12-12 | GSL 2.8 sin cambios. cfitsio: `M_LIB=m`, `-Dg77Fortran` y parche de orden de bytes para wasm; prueba nueva que escribe y relee FITS en memoria. FFTW con SIMD128; parche para que no tome `CLOCK_SGI_CYCLE` como contador de ciclos (`FFTW_MEASURE` no terminaba). Sin contador, MEASURE planifica como ESTIMATE, igual que en Android. Ver `docs/notas/w3-ciencia-wasm.md` |
| W4 glib | ✅ | 2026-12-12 | libffi 3.8.3 (solo wasm), pcre2, proxy-libintl y glib 2.82.5 con 3 parches para Emscripten. El principal arregla las firmas de punteros a función, que en wasm abortan (adaptado de wasm-vips). Todo wasm32 pasa a `-pthread` (Siril necesita hilos). Prueba nueva de glib: hilo, señal vía libffi, GIO; OK en Node y en Android con qemu. Arreglado también que Meson no encontraba libintl con `prefer_static`. Ver `docs/notas/w4-glib-wasm.md` |
| W5 LibRaw y OpenCV | ✅ | 2026-12-12 | LibRaw lee el DNG de prueba en Node (y en Android con qemu, por primera vez ejecutado). OpenCV 4.11.0 con SIMD de wasm: la comprobación de Siril pasa y la prueba (homografía RANSAC, warpers, captura de `cv::Exception`) corre en Node y en qemu. Todo el C++ de wasm32 con excepciones nativas (`-fwasm-exceptions`, si no un `throw` aborta) y setjmp en modo wasm. Ver `docs/notas/w5-libraw-opencv-wasm.md` |
| W6 Texto y gráficos | ✅ | 2026-12-13 | pixman, freetype, fribidi, expat, harfbuzz, fontconfig, cairo y pango para wasm32: pangocairo escribe un título en PNG en Node (comprobado con `tools/comprueba-png.py`). Descubierto que `g_list_free_full` y otros abortaban en la GLib wasm de W4 (el detector de casts ignoraba los avisos con `aka`): parche glib 0004 y parche pango 0001. pango de Android ejecutado por primera vez con qemu. Ver `docs/notas/w6-texto-graficos-wasm.md` |
| W7 Siril para wasm | ✅ | 2026-12-13 | `node siril-cli.js --version` → `siril 1.5.0-f33c0b2`. Además ejecuta scripts: LibRaw, estadística, FFT, ondículas, OpenCV, GSL y guardado FITS/TIFF/PNG en 0,3–0,5 s (`tools/test-siril-wasm.sh`); estadística y FFT idénticas a Linux. Parches Siril 0007–0009 y glib 0005–0006 (manejadores de clase de las señales abortaban en wasm). Android recompilado con los parches nuevos. Ver `docs/notas/w7-siril-wasm.md` |
| W8 Referencia en Node | ✅ | 2026-12-13 | `tools/run-reference-wasm.sh`: 20 tomas con `generar-tomas` en wasm (idénticas bit a bit a las nativas), pipeline de A4 con siril-cli.wasm en Node: las 5 métricas dentro de los límites e **idénticas** a las de Siril de Linux con las mismas tomas (mejora ×6,38). Solo difieren los píxeles del borde vacío que deja la alineación (OpenCV). 17 s en wasm con 1 hilo frente a 5,8 s nativo con 1 hilo. Ver `docs/notas/w8-referencia-node.md` |
| W9 Puente JavaScript | ✅ | 2026-12-13 | Puente C `native/puente/` (cola de comandos en un hilo propio, registro y progreso como eventos JSON vía `gui_iface`, sin parches a Siril), Web Worker de módulo y API `web/motor/siril.js`. `tools/test-siril-web.sh`: Chromium apila las 20 tomas por la API, en memoria (9,7 s) y en OPFS (233 s), métricas idénticas a W8; cancelación comprobada. OPFS ~24× más lento: pendiente para W11. Ver `docs/notas/w9-puente-javascript.md` |
| W10 Página mínima | ✅ | 2026-12-13 | `web/app/`: elegir fotos (botón o arrastrar), apilar con etapas, progreso y cancelación, vista previa estirada y descargas FITS (32 bits) y PNG (16 bits). Tema oscuro, móvil primero; `motor.js` permite cambiar el motor wasm por el nativo de la app. `tools/test-pagina-web.sh`: Chromium móvil y escritorio, 20 tomas, cancelar y reapilar, vista previa analizada, descargas medidas (métricas idénticas a W8), capturas. Solo probado con FITS (RAW/DNG en el Galaxy). Ver `docs/notas/w10-pagina-minima.md` |
| W11 Hilos y memoria | ✅ | 2026-12-13 | OpenMP en wasm con el `libopenmp` de Emscripten (límite de 32 argumentos por región; `tools/regiones-omp.py`: el máximo de Siril es justo 32), FFTW con hilos y SIMD de wasm también en Siril. Chromium (4 núcleos, COOP/COEP): **10,1 s → 7,9 s** de 1 a 4 hilos (alineación −40 %), SIMD −10 % con 1 hilo; montón de 677–804 MB. API `memoria()`. Encontrado y arreglado un uso tras liberar en el puente que colgaba la página con varios hilos. Métricas idénticas a Linux. Pendiente: OPFS lento → W11b. Ver `docs/notas/w11-hilos-memoria.md` |
| W11b OPFS rápido | ✅ | 2026-12-13 | Causa: cada operación de E/S en OPFS cuesta ~300–600 µs fijos (un solo hilo de OPFS en WasmFS) y cfitsio iba en bloques de 2880 bytes (`tools/medir-opfs.sh`). Parche wasm de cfitsio con búfer stdio de 1 MB: apilar en OPFS **267 s → 11,7 s** (1,44× la memoria, que tarda 8,1 s) con 229 MB de memoria wasm frente a 881 MB; métricas idénticas. La página trabaja ya en OPFS (carpeta de sesión por pestaña con Web Locks, borra intermedios). Riesgo anotado: a veces el hilo de OPFS cae a un latido de 50 ms (visto 1 de 5 en la microprueba, nunca en Siril). Ver `docs/notas/w11b-opfs-rapido.md` |
| W12 Publicación web 👤 | ⏳ | | |

Las etapas siguientes están detalladas en [docs/plan.md](docs/plan.md).

## Datos del proyecto

- Dispositivo de pruebas: Samsung Galaxy S24 Ultra (👤 el usuario prueba los APK).
- Compilaciones dentro del repositorio: `build/siril-linux/src/siril-cli` (ignorado por git).
- Entorno en la nube: "Cyril-Galaxy-S24-Ultra" con acceso a dl.google.com, download.gnome.org,
  heasarc.gsfc.nasa.gov, download.osgeo.org, cairographics.org, www.freedesktop.org, ftp.gnu.org, www.fftw.org, www.atnf.csiro.au, www.libraw.org y GitHub.
- Sin emulador Android en la nube (no hay KVM): las pruebas en dispositivo las hace el usuario.

## Registro

- **2026-12-08 · A1**: creada la estructura del repositorio y la documentación base.
- **2026-12-08 · A2**: SDK y NDK instalados en `/opt/android-sdk` (2,5 GB, 73 s) con script idempotente; `source tools/android-env.sh` deja las variables y el PATH listos. Se reinstala en cada contenedor nuevo hasta que A5 lo guarde como script de entorno.
- **2026-12-08 · A3**: siril-cli compilado y probado en Linux. Hallazgos: cairo/pango/gdk-pixbuf obligatorios incluso sin GTK (decidir parche en B/C); `libsiril.a` ya existe; modo tuberías `-p` como posible puente inicial.
- **2026-12-08 · A4**: prueba de referencia automática con 20 tomas sintéticas y verdad conocida; todas las comprobaciones pasan en Linux. Será la prueba de aceptación del binario Android (C7).
- **2026-12-09 · A5**: el entorno instala SDK/NDK y compila siril-cli solo al arrancar; integración continua en GitHub con la prueba de referencia. Rutas de compilación relativas al repositorio.
- **2026-12-09 · A6**: cross-file de Meson para Android arm64-v8a (API 29, NDK r27d) separado en ruta del NDK + configuración; programa C (math, pthread) y biblioteca C++ (libc++ estática) compilan; readelf confirma ELF64 AArch64, `/system/bin/linker64`, nota Android API 29 y alineación de 16 KB. **Etapa A completa.**
- **2026-12-09 · B1**: sistema de recetas para dependencias Android (estáticas con -fPIC, verificación SHA-256, sellos por versión y hash de receta). Probado con lcms2 (autotools), libjpeg-turbo (CMake, NEON) y una receta Meson temporal con dependencia.
- **2026-12-09 · B2**: libffi 3.4.6, pcre2 10.44 (8 bits, sin JIT) y proxy-libintl 0.4 (con `intl.pc` generado). `build-deps.sh` admite fuentes git fijadas por commit porque las descargas "archive" de GitHub están bloqueadas.
- **2026-12-09 · B3**: GLib 2.82.5 compilada sin parches (suma oficial verificada). iconv y zlib vienen de Android. Cross-file reorganizado en constantes para añadir `-I`/`-L` del prefijo. Queda para D: fijar HOME/TMPDIR/XDG desde JNI.
- **2026-12-09 · B4**: cfitsio 4.6.3 (CMake, pthreads, sin curl) en el prefijo; wcslib se toma del subproyecto de Siril y se valida con un nuevo script que compila subproyectos para Android y enlaza una prueba (proyección TAN sobre M42).
- **2026-12-11 · B5**: GSL 2.8 y FFTW 3.3.10 en el prefijo. FFTW solo en precisión simple (Siril no usa la doble). OpenMP del NDK enlazado estático (`-static-openmp`), anotado para C1.
- **2026-12-11 · B6**: yyjson, libpng y libtiff en el prefijo (12 recetas en total). zlib.pc generado para la zlib de Android; fuentes git por etiqueta o commit. Host download.osgeo.org añadido al entorno.
- **2026-12-11 · B7**: LibRaw 0.21.5 para Android (pc corregido a libc++ estático + zlib). Nuevo generador de DNG sintético; el mismo fuente compilado en Linux lee el DNG y todos los valores coinciden.
- **2026-12-11 · B8**: OpenCV 4.11.0 compilado desde fuente solo con los módulos de Siril (sin imgcodecs, que solo usan sus pruebas). `opencv4.pc` generado. La comprobación literal de siril/meson.build pasa. `prefer_static = true` en el cross-file para que Meson use Libs.private.
- **2026-12-11 · B9**: auditoría del prefijo: todo AArch64 y cada paquete enlazado completo en una .so con --no-undefined sin símbolos pendientes (contraprueba verificada). **Etapa B completa.**
- **2026-12-11 · C1**: configuración de Siril para Android documentada. Decisión: compilar cairo y pango (nuevos bloques B10, B11) y hacer gdk-pixbuf opcional con un parche. Parches previstos: gdk-pixbuf, backtrace (API 33) y shm_open (módulo Python).
- **2026-12-11 · B10**: pixman 0.46.4 (NEON A64), freetype 2.13.3 y cairo 1.18.4 en el prefijo; el mismo cairo compilado en Linux dibuja el gráfico de prueba correctamente. kplot añadido a la prueba de subproyectos. Hosts cairographics.org y www.freedesktop.org permitidos.
- **2026-12-11 · B11**: fribidi, expat, fontconfig 2.15 (no 2.16 por Meson), harfbuzz, pango; cairo recompilado con fontconfig. Corregidos dos fallos de herramientas (build-deps no se detenía en meson setup; auditoría con duplicados falsos). **Etapa B completa de verdad.**
- **2026-12-11 · C2**: Siril compila y enlaza para Android a la tercera: parches 0004 (Android = Linux en meson) y 0005 (fallo de Siril sin libcurl) y el script deja de exportar PKG_CONFIG_LIBDIR (se usaba glib-compile-resources ARM64). siril-cli: ARM64, solo libc/libm/libdl/liblog. Etapa C replanificada: C3-C5 ya no hacen falta para compilar; se pasa antes a la prueba en el teléfono.
- **2026-12-11 · C3**: revisión de lo que solo falla al ejecutar. Siril usa la rama AppImage (`$APPDIR/usr/share/siril`) porque Android define `__linux__`; `/tmp` no existe → `TMPDIR`; tuberías con `-r/-w`. Nuevo `siril-env.sh` y `test-entorno.sh`; el build de Linux de referencia pasa a ser relocatable como el de Android. Propuesta opcional: probar el binario Android en la nube con qemu-user y bionic oficial.
- **2026-12-12 · C4**: paquete de prueba. Para no llevar ~100 MB de tomas, se generan en el teléfono con `generar-tomas` (C, mismo modelo que testdata.py; cumple los límites de A4). `probar.sh` comprueba en el propio teléfono ruido (×6,77 en Linux) y alineación con awk; `push-and-run.sh` para adb y alternativa con Termux. Hallazgo: Siril intenta crear un venv de Python en cada arranque → siril-cli se lanza con PATH mínimo.
- **2026-12-12 · C4b**: el paquete corre en la nube sobre el sistema real de Android 15 (qemu-user + binfmt, imagen oficial del emulador extraída sin montar). Encontrados y corregidos: parche 0006 (io_wave.c cortaba la ruta a 79 caracteres), XDG_DATA_DIRS hermético, comprobaciones de éxito por comando y de avisos de fuentes en probar.sh, versión de siril-cli. Diagnóstico: qemu no traduce faccessat (cairo no veía /system/fonts).
- **2026-12-12 · Decisiones**: versión HTML ahora (etapa W, 12 bloques, antes de C5) y una sola interfaz HTML para la web y la app (WebView + motor nativo). Plan actualizado.
- **2026-12-12 · W1**: Emscripten 7.0.5 y cross-file wasm32; prueba en Node y en Chromium sin interfaz con Playwright (`tools/navegador.mjs`). OpenMP compila con emcc y wasm64 funciona en Chromium: se evaluarán en W7 y W11.
- **2026-12-12 · W2**: recetas para wasm32 con las mismas recetas de Android; 6 bibliotecas con su prueba ejecutada en Node. Ejecutar las pruebas destapó un error en la de yyjson que en Android pasaba desapercibido (allí solo se enlazaba); comprobadas además las pruebas ARM64 con qemu.
- **2026-12-12 · W3**: cfitsio, GSL y FFTW para wasm32 con su prueba ejecutada en Node. Dos fallos que solo se ven al ejecutar: cfitsio no conocía el orden de bytes de wasm y FFTW se quedaba midiendo para siempre con un reloj que no avanzaba. Parches en `native/deps/patches/` (ahora entran en la huella); cfitsio y fftw3f recompiladas para Android, pruebas ARM64 OK con qemu.
- **2026-12-12 · W4**: GLib corre en WebAssembly. En wasm, llamar a una función con más argumentos de los que declara aborta, y GObject lo hace por todas partes. Se arregló con un parche adaptado de wasm-vips más casos propios (comparadores, notificaciones); `tools/casts-wasm.py` ayuda a encontrarlos. Las dependencias wasm se recompilan con hilos (adelantado de W11). glib recompilada para Android (fallo latente con libintl), prueba ARM64 OK.
- **2026-12-12 · W5**: LibRaw y OpenCV en WebAssembly. Hizo falta activar las excepciones nativas de wasm en todo el C++ (por defecto un `throw` aborta), lo que arrastró setjmp/longjmp y libffi; todo wasm32 recompilado. Parche mínimo de includes para OpenCV. Las pruebas de LibRaw y OpenCV se ejecutan ahora también en ARM64 con qemu.
- **2026-12-13 · W6**: texto y gráficos en WebAssembly; pango dibuja texto con una fuente real en Node. Al arreglar el detector de casts salió que la GLib wasm de W4 abortaba en `g_list_free_full` (y 4 funciones similares): corregido con un parche nuevo y añadido a la prueba de glib. Pruebas de pixman/fontconfig corregidas (`NULL` sin `<stddef.h>`); en Android recompiladas y comprobadas con qemu, incluido pango por primera vez.
- **2026-12-13 · W7**: Siril compila y corre en WebAssembly (sin OpenMP por ahora). Pocos errores de compilación; los problemas reales fueron al ejecutar: GObject llama a los manejadores de clase de las señales con un argumento de más (en wasm aborta; arreglado en GLib para todas las señales) y dos llamadas con firma equivocada en Siril. Siril wasm tocaba el venv de Python real de la máquina: desactivado en Emscripten. Comparado con Linux: carga, estadística, FFT y ondículas idénticas; la rotación de OpenCV difiere solo en el contorno del recorte.
- **2026-12-13 · W8**: el pipeline de referencia (convertir, alinear y apilar 20 tomas) funciona en Node con las mismas métricas que Siril de Linux, cifra por cifra; también las tomas sintéticas salen idénticas. Las únicas diferencias son de redondeo de OpenCV en el contorno vacío de las tomas alineadas. wasm es ~3× más lento que nativo a igualdad de hilos: SIMD de wasm y OpenMP quedan para W11.
- **2026-12-13 · W9**: el motor de Siril ya se controla desde JavaScript: un Web Worker con Siril en wasm, una API de comandos con registro, progreso y cancelación, y archivos en memoria o en el disco del navegador (OPFS). Chromium apila el conjunto de referencia por la API con los mismos resultados que W8. Con OPFS funciona pero es ~24× más lento (muchas E/S pequeñas, por confirmar): se ataca en W11.
- **2026-12-13 · W10**: primera página usable: se eligen las fotos, se apilan viendo el progreso (y se puede cancelar), se ve el resultado estirado y se descarga en FITS o PNG. La prueba automática la recorre en vista de móvil y de escritorio con capturas; el FITS descargado da las mismas métricas que W8. Falta probarla con DNG reales del Galaxy.
- **2026-12-13 · W11**: Siril usa varios núcleos en el navegador (OpenMP de Emscripten, FFTW con hilos, SIMD de wasm): apilar las 20 tomas baja de 10,1 s a 7,9 s en Chromium con 4 núcleos; memoria medida (máximo ~800 MB) y expuesta en la API. Al medir apareció un cuelgue intermitente: el puente leía la orden después de entregarla al hilo del motor, que a veces ya la había liberado. Herramientas nuevas para depurar hilos en el navegador. OPFS pasa a un bloque propio (W11b) antes de publicar.
- **2026-12-13 · W11b**: OPFS deja de ser lento: no era la cantidad de datos sino el número de operaciones, cada una con un viaje de ida y vuelta al hilo de OPFS. Con un búfer de 1 MB en cfitsio, apilar en el disco del navegador tarda 11,7 s en vez de 267 s y usa la cuarta parte de memoria que en modo memoria. La página pasa a OPFS por defecto, con una carpeta por pestaña que se limpia sola. Encontrado un fallo intermitente de Emscripten (el hilo de OPFS a veces solo atiende cada 50 ms) que aún no ha aparecido en Siril: anotado para vigilarlo en el Galaxy.
