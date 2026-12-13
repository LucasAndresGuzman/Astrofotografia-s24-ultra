# W9 · Puente JavaScript (2026-12-13)

**Hecho cuando:** prueba en Chromium: apila por la API. ✅

`tools/test-siril-web.sh` abre `web/pruebas/apilar.html` en Chromium sin interfaz (Playwright).
La página sube las 20 tomas de W8 al motor, ejecuta `data/reference/pipeline.ssf` comando a
comando por la API, lee `result.fit` y lo devuelve al servidor de prueba, donde se mide con
`tools/testdata.py metrics`. Se hace dos veces: archivos en memoria y en OPFS.

| | memoria | OPFS |
|---|---|---|
| arranque del motor | ~250 ms | ~230 ms |
| convert | 13 ms | 104,7 s |
| register | 2,4 s | 72,2 s |
| stack | 7,0 s | 56,3 s |
| métricas | dentro de límites, **idénticas** a W8 | ídem |

Además, la página comprueba que `result.fit` está en el OPFS del origen leyéndolo con
`navigator.storage` (sin pasar por el motor), y que la cancelación funciona: un `register`
cancelado a mitad acaba en `error`, el `stat` que esperaba en cola en `cancelado`, y el motor
sigue aceptando comandos.

## Arquitectura

```
página ──MotorSiril (web/motor/siril.js)──postMessage──▶ Web Worker de módulo (motor-worker.js)
                                                          │ cwrap
                                                          ▼
                                       siril-motor.wasm: siril_puente.c + libsiril.a
                                          hilo "siril-puente": cola de comandos → Siril
```

- **`native/puente/siril_puente.{h,c}`** sustituye a `main-cli.c`: el mismo arranque que
  `siril-cli` y, en vez de leer un script, un hilo propio que saca líneas de una cola y las
  ejecuta como `execute_script()`. El registro y el progreso salen poniendo funciones propias
  en `gui_iface` (sin parches a Siril) y se acumulan como líneas JSON que el worker recoge
  cada 50 ms (`siril_puente_eventos`). El progreso se limita a un evento cada 100 ms salvo
  cambios de texto, inicio y fin. El hilo JS nunca se bloquea.
  El mismo C servirá para la etapa D (Android), con JNI en lugar de Emscripten.
- **`web/motor/motor-worker.js`**: carga el módulo, monta OPFS si se pide y responde a
  `iniciar`, `ejecutar`, `escribir`, `leer`, `listar`, `borrar` y `cancelar`. `ejecutar` se
  responde cuando llega el evento de fin de ese comando, con su estado, duración y las líneas
  de registro que produjo.
- **`web/motor/siril.js`**: la API para la interfaz (`MotorSiril.crear`, `ejecutar`, `script`,
  `escribir`, `leer`, `listar`, `borrar`, `cancelar`, `cerrar` y los avisos `alRegistro`,
  `alProgreso`, `alComando`, `alSalida`). Es la API que la app Android imitará sobre el motor
  nativo (decisión de W: una sola interfaz HTML).
- **`tools/build-siril-web.sh`**: compila el puente con las opciones de `main-cli.c` (desde
  `compile_commands.json`) y reenlaza la orden de `siril-cli` cambiando `main-cli.c.o` por el
  puente: módulo ES (`EXPORT_ES6`, necesario para que los hilos se creen como Workers que
  cargan `siril-motor.js` y no el script del worker), `WASMFS` y 8 hilos precreados.

## Problemas encontrados

- `gfit` es NULL hasta que `main()` de `main-cli.c` lo reserva; el primer `load` caía en
  `free_image_data`. El puente lo reserva al arrancar.
- Con `MODULARIZE` clásico, los hilos de Emscripten cargan `_scriptName`, que dentro de un
  Worker es la URL del worker, no la del motor. Con `EXPORT_ES6` usan
  `new URL("siril-motor.js", import.meta.url)`.
- La API `FS` de JavaScript con WasmFS no tiene `FS.isDir`: se miran los bits de `mode`.
- En OPFS no hay enlaces simbólicos: `convert` copia las tomas en vez de enlazarlas (aviso
  "Symbolic link could not be made") — de ahí parte de sus 105 s.
- `siril-cli` escribe "running command (null)" en stdout: `%lu` con `time_t` de 64 bits en
  `command_line_processor.c`. Inofensivo, solo afecta a esa línea de stdout.

## Pendiente (W11)

- **OPFS es ~24× más lento que memoria.** Hipótesis sin comprobar: cfitsio lee y escribe en
  bloques de 2880 bytes y cada operación de WasmFS con OPFS se pasa al hilo de OPFS y vuelve.
  Ideas: búfer grande de stdio (`setvbuf`) en el driver de archivos de cfitsio, trabajar en
  memoria y copiar a OPFS solo entradas y resultados, o un backend propio. La memoria no
  basta para datos reales del Galaxy (decenas de tomas de 50 MP), así que hay que
  arreglarlo.
- Siril corre con 1 hilo (sin OpenMP); `crossOriginIsolated` ya es `true` con el servidor
  de prueba (COOP/COEP), base para los hilos de W11.
- Aviso de enlace `-pthread + ALLOW_MEMORY_GROWTH` (`GROWABLE_ARRAYBUFFERS`).
- `motor.leer` de archivos grandes copia todo por memoria; para W10 bastará, para descargas
  grandes conviene leer directamente de OPFS en la página.
