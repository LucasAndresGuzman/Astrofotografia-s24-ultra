# W7 · Siril para WebAssembly (2026-12-13)

**Hecho cuando:** siril-cli.wasm responde a `--version` en Node. ✅

```
$ node build/siril-wasm/src/siril-cli.js --version
siril 1.5.0-f33c0b2          (0,14 s)
```

Además ejecuta scripts de verdad: `tools/test-siril-wasm.sh` carga el DNG sintético
(LibRaw), calcula estadísticas, FFT (FFTW), ondículas, rotación y remuestreo (OpenCV),
extracción de fondo (GSL) y guarda en FITS, TIFF y PNG: 0,3–0,5 s en Node.

## Cómo se compila

`tools/build-siril-wasm.sh`, el mismo método que Android: copia `siril/` a
`build/siril-src-wasm`, aplica `native/patches/`, configura con los cross-files de
Emscripten y el prefijo wasm32, y compila con `ninja -k 0`. Mismas opciones que Android
salvo OpenMP (desactivado por ahora: sin él `setcpu` no existe y Siril usa 1 procesador).

La primera compilación dio solo 3 tipos de error (~35 s para todo Siril):

| Error | Arreglo |
|---|---|
| `std::lower_bound`, `std::nothrow` sin declarar (image.hpp, librtprocess) | 0007: `#include <algorithm>` / `<new>` |
| `_fseeki64` (Windows) en ser.c | 0008: `fseeko` también con `__EMSCRIPTEN__` |
| Enlace: `pthread_getaffinity_np`, `__sched_cpucount` (GLib) | glib 0005 (ver abajo) |

Opciones de enlace (cuarto cross-file, `build/siril-wasm.ini`):

- `-O2` al enlazar: sin él emcc enlaza las variantes de **depuración** de libc y libc++.
- `-sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4GB`: por defecto la memoria quedaba **fija en
  16 MB**.
- `-sSTACK_SIZE=8MB -sDEFAULT_PTHREAD_STACK_SIZE=2MB`: por defecto 64 KB.
- `-sNODERAWFS=1 -sEXIT_RUNTIME=1`: versión para Node con los archivos reales de la máquina
  (W7/W8). La del navegador (W9) usará otro sistema de archivos.
- Meson añade solo `-sPTHREAD_POOL_SIZE=4` (dependencia de hilos); revisar en W11.

Resultado: `siril-cli.js` (150 KB) + `siril-cli.wasm` (16 MB sin comprimir).

## Parches nuevos

Siril (`native/patches/`, se aplican también a Android y a Linux):
- **0007-includes-estandar**: cabeceras que faltaban. Candidato a upstream.
- **0008-emscripten**: `meson.build` trata Emscripten como Linux sin `-rdynamic` (exportaría
  todos los símbolos) ni `-lrt`; `fseeko` en ser.h; **memoria disponible y usada** a partir
  del montón de WebAssembly (sin `/proc/meminfo`, Siril creía tener 0 bytes libres); y **no
  preparar el venv de Python** al arrancar.
- **0009-firmas-wasm**: dos llamadas por puntero con la firma equivocada. Candidato a
  upstream.

GLib (`native/deps/patches/wasm32/glib/`):
- **0005-sin-getaffinity**: Emscripten declara `pthread_getaffinity_np` pero no la
  implementa; GLib solo miraba la cabecera y `g_get_num_processors` no enlazaba.
- **0006-vfuncs-de-senales**: ver abajo.

La prueba de la receta glib llama ahora a `g_get_num_processors` y emite una señal con
manejador de clase (ejecutada en Node y, la de Android, con qemu).

## Los fallos de firma al ejecutar

1. **Manejadores de clase de las señales (GLib, general).** Siril abortaba al arrancar en
   `_g_cclosure_marshal_INT__BOXEDv` (señal `handle-local-options` de GApplication). La vfunc
   de clase se llama a través del marshaller de la señal, que añade un último argumento
   `user_data` que la vfunc no declara (aquí 2 argumentos y se llamaba con 3). En x86/ARM
   sobra y no pasa nada; en wasm aborta, y le pasa a **toda señal con manejador de clase**.
   Arreglo en un solo sitio (glib 0006): con `__EMSCRIPTEN__` los meta-marshallers de clase
   e interfaz llaman a la vfunc con libffi sin ese argumento (mismo mecanismo que el
   marshaller genérico, que ya funcionaba en W4).
2. **`activate` de main-cli.c**: el manejador no declaraba `user_data` (0009).
3. **`g_strdup` como `GCopyFunc`** en preprocess.c (calibración): encontrado por el análisis
   estático (0009).

Análisis estático de Siril (`tools/avisos-casts.py` + `casts-wasm.py`): 40 avisos, 7
marcados; solo preprocess.c era real (lcms: los dos tipos de la unión tienen la misma
firma; `qsort` con `(PFI)`: la llamada se tipa con los argumentos reales). Revisados a mano
además todos los `g_signal_connect`, `G_OPTION_ARG_CALLBACK`, funciones de hilos, de
`g_thread_pool`, y los `GCompareFunc`/`GDestroyNotify`/`GFunc` con cast del código sin GTK:
el único malo era `activate`.

## Incidente: el venv de Python de la máquina

Antes de 0008, Siril wasm intentó comprobar y recrear el venv de Python
(«Failed to fork… Recreating the venv»). Con `NODERAWFS` es el `~/.local/share/siril/venv`
real de la máquina: cambió la fecha de la carpeta. El contenido sigue ahí, y es solo el venv
de pruebas que dejó el Siril de Linux de la etapa A. Desde 0008 no se toca. En el teléfono
(C4) se evitaba lanzando siril-cli sin python3 en el PATH.

## Comparación con el Siril nativo de Linux

Mismo script en `build/siril-linux` (x86-64, con OpenMP):

| Paso | Resultado |
|---|---|
| Carga del DNG + `stat` | idéntico (las 6 cifras) |
| `fftd` (magnitud y fase) | archivos idénticos bit a bit |
| `wavelet` + `wrecons` | idéntico |
| `rotate 10` (OpenCV, Lanczos4, recorte) | 390 de 196 608 píxeles distintos |

Los distintos están en el **contorno de la zona vacía** que deja el giro: en un lado valen
0 (fuera) y en el otro tienen valor. OpenCV decide ese contorno con aritmética de punto fijo
y sus rutas SIMD (AVX2 en x86, SIMD128 en wasm) redondean distinto justo en la frontera. No
es un error de cálculo; W8 lo juzgará con los límites de `data/reference/limits.json`.

## Para los bloques siguientes

- W8: el pipeline de referencia (20 tomas) en Node con `generar-tomas` también en wasm.
- W9: versión del navegador sin `NODERAWFS` (OPFS), fontconfig con `/fuentes` y
  `FONTCONFIG_FILE`, `LANG`/carpeta de datos de Siril (`/usr/local/share/siril` por defecto;
  aviso de locale sin importancia).
- W11: OpenMP (Emscripten lo compila desde W1), `PTHREAD_POOL_SIZE`, aviso de emcc
  «-pthread + ALLOW_MEMORY_GROWTH may run non-wasm code slowly» (probar
  `-sGROWABLE_ARRAYBUFFERS`).
