# W11 · Hilos y memoria (2026-12-13)

**Hecho cuando:** tiempos y memoria medidos; usa varios núcleos. ✅

Siril en wasm pasa a usar OpenMP, como en Linux y Android. El motor del navegador reparte el
trabajo entre los núcleos y se midieron tiempo y memoria con 1, 2 y 4 hilos. Al medir salió
un fallo del puente de W9 que colgaba la página de vez en cuando.

## Aislamiento entre orígenes (COOP/COEP)

Los hilos de wasm necesitan `SharedArrayBuffer`, y el navegador solo lo da si la página está
aislada:
- `Cross-Origin-Opener-Policy: same-origin`;
- `Cross-Origin-Embedder-Policy: require-corp`.

`tools/servidor-web.mjs` los envía desde W9 (también `Cross-Origin-Resource-Policy`). La
página de prueba anota `crossOriginIsolated=true` en cada medida. GitHub Pages no permite
cabeceras propias: en W12 hará falta otra vía, p. ej. un service worker que las añada
(técnica de coi-serviceworker) o servir desde otro sitio.

## OpenMP en wasm

- **Runtime:** Emscripten 7 trae su propio `libopenmp` (el de LLVM, `system/lib/openmp`) y lo
  enlaza solo con `-fopenmp`. `tools/build-siril-wasm.sh` pasa a `-Dopenmp=true` y no hace
  falta receta.
  - Primero probé una receta con libomp de LLVM 21. Falló al ejecutar: "Too many args to
    microtask: 20!". En wasm, el despachador de regiones paralelas necesita un caso por
    número de argumentos, y el genérico llegaba a 15.
  - El de Emscripten llega a 32 (está en su ChangeLog), así que la receta se quitó.
- **Límite de 32 argumentos:** `tools/regiones-omp.py` compila cada unidad de Siril a IR de
  LLVM y cuenta los argumentos de cada `__kmpc_fork_call`. Hay 280 unidades y 338 regiones.
  - El máximo es justo 32, en `mpp_warp_stack.cpp`. Le siguen `mpp_stack.cpp` con 22, y
    `cosmetic_correction.c` y `star_finder.c` con 20.
  - Pasa, pero sin margen. Si al actualizar Siril alguna región supera 32, el script falla;
    hay que ejecutarlo al cambiar de versión.
- **FFTW:** se compila con `--enable-threads` (`libfftw3f_threads.a`). Siril detecta "FFTW
  linked against pthreads: will use OpenMP callback" y reparte las FFT con sus propios hilos
  OpenMP. No hace falta la variante OpenMP de FFTW.
- **Hilos de reserva:** `-sPTHREAD_POOL_SIZE=navigator.hardwareConcurrency+2`, es decir, uno
  por núcleo para OpenMP más el hilo del motor y el de OPFS. Así no se crean Workers a mitad
  de un comando, cosa que exige volver al bucle de eventos y en wasm se puede bloquear.
- **Comprobaciones:**
  - `test-siril-wasm.sh` da W7 OK, con "Parallel processing enabled: using 4 logical
    processors".
  - `run-reference-wasm.sh` da W8 OK, con métricas idénticas a Linux.
  - La prueba de la FFT ahora ignora la tarjeta `DATE` del FITS. Antes fallaba si las dos
    ejecuciones caían en segundos distintos.

## Medidas

`tools/medir-web.sh` apila las 20 tomas de referencia en Chromium 158 sin interfaz. Usa la
página de W9 con `?hilos=N` (`setcpu N`) y toma la mediana de 3 ejecuciones. Máquina de la
nube con 4 núcleos; archivos en memoria.

| hilos | convert | register | stack | total | memoria wasm | en uso |
|---|---|---|---|---|---|---|
| 1 | 17 ms | 2542 ms | 7345 ms | 10,1 s | 677 MB | 529 MB |
| 2 | 15 ms | 1755 ms | 6102 ms | 8,2 s | 804 MB | 533 MB |
| 4 | 42 ms | 1540 ms | 6028 ms | 7,9 s | 785 MB | 539 MB |

Con SIMD de wasm también en Siril (`-msimd128`; ya lo usaban FFTW y OpenCV):

| hilos | convert | register | stack | total | memoria wasm | en uso |
|---|---|---|---|---|---|---|
| 1 | 14 ms | 2422 ms | 6407 ms | 9,1 s | 677 MB | 529 MB |
| 4 | 42 ms | 1422 ms | 6318 ms | 8,0 s | 779 MB | 539 MB |

- Con 1 hilo, SIMD gana un 10 %; con 4 hilos no cambia, porque lo limitan los núcleos.
- Métricas idénticas: `test-siril-wasm` da W7 OK y `run-reference-wasm` da W8 OK, cifra por
  cifra con Linux.
- No añade requisitos al navegador, así que queda activado por defecto (`SIMD=0` lo quita).

- **memoria wasm**: tamaño del montón de wasm al terminar. Solo crece, así que es el máximo
  usado.
- **en uso**: lo reservado con malloc en ese momento.
- Los 230 MB de las tomas están dentro, porque en modo memoria los archivos viven en el
  montón.
- Siril calcula unos 3,4–3,5 GB disponibles (3447 MB con 4 hilos): el límite de 4 GB menos
  lo ya reservado.

Comparación con Node, que pasa la E/S de los hilos al hilo principal:

| | 1 hilo | 4 hilos |
|---|---|---|
| Node, pipeline completo | 17,1 s | 12,0–12,9 s |
| Linux nativo, pipeline completo | 5,8 s | ~2,0 s |

- **Qué escala:** la alineación (`register`) gana un 40 % con 4 hilos. El apilado gana menos
  (−18 %), porque buena parte es leer y normalizar las 20 tomas.
- **Por qué no más:** con 4 núcleos, Chromium y el servidor compiten con los hilos de Siril.
  En el Galaxy (8 núcleos) la ganancia debería ser mayor; se medirá en W12.

## Memoria

- **Configuración:** el motor arranca con 64 MB y crece hasta 4 GB, el máximo de wasm32.
- **Nueva función `memoria()`:** la API (`web/motor/siril.js`) la expone a través de
  `siril_puente_memoria` (C). Devuelve:
  - `reservada`: tamaño del montón;
  - `en_uso`: `mallinfo`;
  - `maxima`;
  - `disponible`: la que Siril cree que tiene;
  - `hilos`: `com.max_thread`.
- **Riesgo en el móvil:** reservar 800 MB de un bloque puede fallar en Chrome para Android,
  aunque el límite sea 4 GB. Si pasa, Siril verá un fallo de malloc a mitad de un comando.
  Se verá en W12 con el Galaxy. Opciones si falla:
  - limitar con `setmem`;
  - no tener las tomas en el montón (OPFS);
  - apilar por lotes.
- **mimalloc** (`-sMALLOC=mimalloc`, mejor con muchos hilos):
  - no enlazaba porque el parche 0008 usa `mallinfo`;
  - con un apaño solo ganaba ~6 %;
  - se descarta, sigue dlmalloc.
- **Pruebas descartadas:**
  - `INITIAL_MEMORY` de 1 GB no cambió nada y quedó en 64 MB;
  - `KMP_HOT_TEAMS_MAX_LEVEL` se retiró.

## El cuelgue: un uso tras liberar en el puente

- **Síntoma:** con `setcpu 4`, la página dejaba a veces de recibir la respuesta de un comando.
  El motor seguía vivo, pero la página esperaba un id que nunca llegaba.
- **Cómo se encontró:**
  1. `tools/pilas-navegador.mjs` pausa cada Worker con el protocolo de depuración de Chrome y
     vuelca su pila.
  2. Los hilos bloqueados en `memory.atomic.wait` no se pueden pausar. Para eso,
     `tools/futex-troceado.sh` compila un `emscripten_futex_wait` que espera en trozos de
     200 ms (cuentan como despertares espurios). Se enlaza con `ENLACE_EXTRA`.
  3. Las pilas mostraron el motor **ocioso** en `g_async_queue_pop`: el comando ya había
     terminado.
- **Causa:** `siril_puente_enviar` hacía `g_async_queue_push(cola, o); return o->id;`. Tras
  el push, la orden es del hilo del motor. Con varios hilos, a veces la ejecutaba y la
  liberaba antes de que el `return` leyera `o->id`. La página recibía basura como id y
  esperaba para siempre.
  - Con un hilo la carrera casi nunca se daba, y por eso no salió en W9.
- **Arreglo:** guardar el id en una variable local antes del push.
  - Comprobado con 6 de 6 ejecuciones con 4 hilos en la versión de depuración, más las de
    medida.
- **Otros arreglos:**
  - El progreso con `NaN` se envía como −1 (`nan` rompía el JSON).
  - El Worker ya no tira todo el lote si una línea de eventos no es JSON válido: la manda
    como error.
  - `apilar.html?depurar` registra cada línea del registro con su hora, más stderr y los
    eventos de comando.

## Pruebas de bloques anteriores con el motor nuevo

- **`test-siril-web.sh`: W9 OK.**
  - En memoria: 6,9 s, con un montón de 776 MB.
  - En OPFS: 240 s, igual que en W9 aunque haya 4 hilos, así que lo que limita es la E/S.
    Pero el montón se queda en 191 MB (20 MB en uso), porque las tomas no están en memoria.
    Ese es el motivo para arreglar OPFS (W11b).
- **`test-pagina-web.sh`: W10 OK**, en móvil y escritorio. Apila en 8,3–9,9 s, y las
  métricas del FITS descargado son idénticas a W8.

## Pendiente

- **OPFS sigue ~24× más lento** que la memoria (W9). No se atacó en este bloque. Queda como
  bloque propio (W11b) antes de publicar. Es lo que permitirá no tener las tomas en el
  montón en el móvil.
- **Cabeceras COOP/COEP en GitHub Pages** (W12): ver arriba.
- **Medidas en el Galaxy** (W12): núcleos, límite real de memoria de Chrome para Android.
- **Aviso de Emscripten** al enlazar: con hilos y memoria que crece, el código JS (no el wasm)
  puede ir lento, porque revisa las vistas del montón; sugiere `-sGROWABLE_ARRAYBUFFERS=2`.
  El JS del motor solo mueve archivos y eventos, así que no se ha tocado; se puede probar
  cuando los navegadores lo admitan bien.
