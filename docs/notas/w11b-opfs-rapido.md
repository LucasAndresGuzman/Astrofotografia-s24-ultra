# W11b · OPFS rápido (2026-12-13)

**Hecho cuando:** apilado en OPFS a menos de 2× el tiempo en memoria, mismas métricas. ✅
Queda en **1,44×** (11,7 s frente a 8,1 s), con métricas idénticas a W8.

Apilar en OPFS (el disco privado del navegador) tardaba 240–267 s, frente a 8 s en memoria.
La causa es el coste fijo de cada operación de E/S, no la cantidad de datos. Un búfer grande
en cfitsio lo deja en 11,7 s. Con eso, la página pasa a trabajar en OPFS por defecto. Así las
fotos ya no ocupan la memoria de wasm, que es lo que se acaba en el móvil.

## Diagnóstico

1. **Por pasos** (`ALMACENAMIENTO=opfs tools/medir-web.sh 4`): convert 138 s, register 74 s,
   stack 55 s.
   - `convert` en memoria tarda 17 ms, porque solo crea enlaces simbólicos.
   - OPFS no tiene enlaces, así que Siril copia cada toma con `fits_copy_file`. cfitsio copia
     registro a registro, en bloques de 2880 bytes.
2. **Microprueba** (`tools/medir-opfs.sh`, nueva): escribir y leer 16 MB en WasmFS.

   | | escribir | leer |
   |---|---|---|
   | memoria, bloques de 2880 B | 26 ms | 4 ms |
   | OPFS, bloques de 2880 B | 3430 ms (590 µs/op) | 1711 ms (294 µs/op) |
   | OPFS, bloques de 28 800 B | 392 ms (674 µs/op) | 216 ms (371 µs/op) |
   | OPFS, bloques de 1 MB | 83 ms (190 MB/s) | 25 ms (640 MB/s) |
   | OPFS, stdio de 2880 B, búfer por defecto (1 KB) | 3844 ms | 3798 ms |
   | OPFS, stdio de 2880 B, búfer de 64 KB | 365 ms | 230 ms |
   | OPFS, stdio de 2880 B, búfer de 1 MB | 87 ms | 46 ms |
   | OPFS, stdio de 2880 B, búfer de 4 MB | 56 ms | 26 ms |

   - **Coste fijo:** cada operación cuesta ~300–600 µs, sea del tamaño que sea. El backend
     OPFS de WasmFS pasa cada read, write, stat, open y close a **un único hilo de OPFS**,
     que es el que puede usar los `FileSystemSyncAccessHandle`, y espera la respuesta.
   - Abrir y cerrar cuestan ~300 µs; `stat`, ~270 µs.
   - **Trampa de musl:** `setvbuf(f, NULL, …)` no cambia el tamaño del búfer. Hay que darle
     el búfer.

## Arreglo

`native/deps/patches/wasm32/cfitsio/0001-bufer-stdio-opfs.patch`, solo para Emscripten:
- el controlador de archivos de cfitsio (`drvrfile.c`) da a cada `FILE` un búfer propio de
  1 MB;
- lo libera al cerrar;
- vacía el búfer antes de `ftruncate`.

Por cfitsio pasa toda la E/S de FITS de Siril. Las lecturas y escrituras secuenciales se
agrupan en operaciones de 1 MB. Cuesta 1 MB de memoria por FITS abierto (20 al apilar 20
tomas).

Resultado (`tools/medir-web.sh`, Chromium, 4 núcleos, mediana de 3 ejecuciones):

| | hilos | convert | register | stack | total | memoria wasm | en uso |
|---|---|---|---|---|---|---|---|
| OPFS antes (W11) | 4 | 138 482 ms | 73 612 ms | 55 031 ms | 267,4 s | 159 MB | 23 MB |
| OPFS ahora | 1 | 2309 ms | 5121 ms | 7329 ms | 15,0 s | 137 MB | 16 MB |
| OPFS ahora | 4 | 2145 ms | 3579 ms | 5539 ms | **11,7 s** | 229 MB | 25 MB |
| memoria | 4 | 47 ms | 1339 ms | 6527 ms | 8,1 s | 881 MB | 577 MB |

- **Velocidad:** OPFS es 23× más rápido que antes y queda a 1,44× de la memoria.
- **Memoria:** usa **la cuarta parte de memoria de wasm**. En memoria, las fotos, las tomas
  convertidas y las alineadas viven todas en el montón. Con fotos reales del Galaxy (decenas
  de 50 MP) solo cabe así.
- **Lo que falta:** casi toda la diferencia es la copia de `convert` (2,1 s).

## La página trabaja en OPFS

- **Por defecto:** `web/app/app.js` usa OPFS y, si el navegador no lo tiene (p. ej.
  navegación privada), memoria. `?almacenamiento=memoria|opfs` lo fuerza.
- **Carpeta de sesión** (`web/motor/siril.js`): OPFS es del origen, no de la pestaña, así que
  dos pestañas con la misma carpeta se pisarían.
  - Sin `carpeta`, cada motor usa `sesion-<fecha>-<azar>` y la marca con un candado de Web
    Locks que dura lo que la pestaña.
  - Al arrancar se borran las carpetas `sesion-*` cuyo candado está libre, porque son de
    pestañas cerradas.
  - `cerrar()` suelta el candado.
- **Intermedios:** al terminar de apilar, la página borra `process/` (tomas convertidas y
  alineadas: varias veces el tamaño de las fotos). Quedan las fotos y los resultados.
- **Prueba** (`tools/test-pagina-web.sh`, ampliada), en móvil y escritorio:
  - una sola carpeta de sesión, con `lights`, `result.fit`, `resultado-estirado.png` y
    `vista.jpg`, sin `process`;
  - al recargar, la sesión vieja se borra y hay una nueva;
  - ningún aviso de "OPFS no disponible";
  - métricas del FITS descargado idénticas a W8;
  - apila en 14,3–14,8 s (en memoria eran 8–10 s).

## Comprobaciones

- `test-siril-wasm.sh`: W7 OK.
- `run-reference-wasm.sh`: W8 OK, cifra por cifra con Linux. El parche también actúa en Node.
- `test-siril-web.sh`: W9 OK. Memoria 6,2 s, OPFS 13,1 s (antes 240 s), métricas idénticas.
- `test-pagina-web.sh`: W10 OK, ahora con OPFS.

## Riesgo encontrado: pérdida del aviso al hilo de OPFS

En 1 de 5 ejecuciones de `medir-opfs.sh`, a mitad de la prueba cada operación de OPFS pasó a
tardar justo 50 ms (`stat`) o 100 ms (abrir y cerrar) y siguió así hasta el final.
- **Mecanismo:** el hilo de OPFS de Emscripten espera trabajo con `Atomics.waitAsync`. Si esa
  cadena de avisos se rompe, solo atiende su cola con un latido de respaldo cada 50 ms
  (`_wasmfs_thread_utils_heartbeat`). La causa exacta dentro de Emscripten no está
  localizada.
- **En Siril no ha aparecido:** en ~12 ejecuciones con OPFS los tiempos son estables (11–15 s).
  Si pasara, un apilado tardaría minutos.
- **Cómo reconocerlo:** tiempos múltiplos de 50 ms por operación en `medir-opfs.sh`, o un
  apilado en OPFS muchas veces más lento sin motivo.
- **Siguiente paso, si aparece:** sustituir el latido por uno que vuelva a armar la espera
  (`--js-library`), o un backend propio.

## Pendiente

- **Etapa "Vista" más lenta en OPFS:** en la página, la diferencia con `medir-web` es de
  ~2,3–2,8 s en OPFS y ~0,2 s en memoria. Probablemente `savepng` o `savejpg` por stdio con
  el búfer de 1 KB, o las operaciones sueltas (stat, open) de `load`. Hay que medirlo por
  comando.
- **`convert` copia las tomas** (2,1 s con 230 MB). Con fotos RAW esto no pasa: `convert`
  escribe FITS nuevos.
- **LibRaw** lee los RAW con su propio flujo; hay que medir con DNG reales del Galaxy en W12.
- **Riesgo del latido de 50 ms**, ver arriba.
