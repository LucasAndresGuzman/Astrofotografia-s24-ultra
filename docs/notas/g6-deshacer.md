# G6 · Historial y deshacer

Objetivo del plan: pila de deshacer usando la de Siril. Hecho cuando: deshacer 5 pasos
restaura la imagen exacta.

## La pila de Siril

Siril guarda el estado de la imagen antes de cada proceso: `undo_save_state()`, desde
`generic_image_worker`. Cada estado es un archivo de intercambio en `com.pref.swap_dir` con
los píxeles tal cual, más el WCS y el perfil ICC. El botón de deshacer de la interfaz
(`undo_display_data()`) los recupera **exactos**, porque no recalcula nada.

Pero:
- **en scripts estaba apagada**: `com.script` la saltaba, y siril-cli y el motor de la app
  corren todo como script;
- **no había comandos** para deshacer.

## G6a: el parche 0016

`native/patches/0016-historial-en-scripts.patch`:
- **`history on|off`** activa la pila en scripts. Está apagada por defecto: cada paso es una
  copia entera de la imagen (12 MP en color y 32 bits son 144 MB). Apagarla, o cargar otra
  imagen, la vacía.
- **`history`** sin nada lista los pasos: `Undo 1: …` (el más antiguo primero) y `Redo 1: …`
  (el siguiente primero).
- **`undo [n]`** y **`redo [n]`** deshacen o rehacen n pasos (1 por defecto) con la misma
  función que el botón de la interfaz. Si no hay n pasos, no hacen nada y dan error.
- El trabajador genérico y la deconvolución (que guarda su propio estado) miran `undo_wanted()`
  en vez de `com.script`. En la interfaz gráfica, todo igual.
- **Fallo de Siril arreglado de paso**: el resumen del paso iba a `undo_save_state()` como
  formato de printf. «Color saturation 50%, threshold 1.00» lleva `%,`: glibc lo copia tal
  cual, pero el `vsnprintf` de Emscripten dejaba el texto vacío. Ahora va con `"%s"`. Pasa
  también en la interfaz gráfica; candidato a upstream.

Detalles:
- **`makepsf` también cuenta como un paso**, aunque no cambie la imagen. Pasa igual en la
  interfaz gráfica. Deshacer una deconvolución son dos pasos (`rl` y `makepsf`).
- `platesolve` no guarda estado en scripts (`astrometry_solver.c` lo salta aparte).
- En wasm, los archivos de intercambio van a `/tmp`, que es memoria. Para fotos grandes habrá
  que llevarlos al almacenamiento del navegador (`set core.swap_dir=…`).

`web/app/historial.js` (sin DOM) da los comandos y lee `history`, `undo` y `redo` (o su
error). 2 pruebas unitarias × 2 (Node y Chromium), con registros de verdad de siril-cli.

**Prueba** `tools/test-historial-web.sh` (también en CI), con la imagen de referencia de A4 y
un guion de cinco pasos (los comandos de Editar): `subsky -auto` → `denoise -mod=0.8` →
`asinh -human 50 0` → `satu 0.5 1` → `curves …`. Se guarda la imagen después de cada paso;
el motor wasm y siril-cli corren el mismo guion.

| Comprobación | Motor wasm | siril-cli |
|---|---|---|
| Deshacer 5 pasos = la imagen de partida | bit a bit (50 ms) | bit a bit |
| Rehacer 5 = la imagen editada | bit a bit (50 ms) | bit a bit |
| Deshacer 2 = después del paso 3; rehacer 1 = después del paso 4 | bit a bit | bit a bit |
| Cada paso, wasm frente a siril-cli | máx. 1e-5 | — |
| El historial (descripción de cada paso) | igual que siril-cli | — |

Además, en el motor wasm:
- sin `history on` no hay nada que deshacer (error);
- pedir más pasos de los que hay da error y no toca la imagen;
- cargar otra imagen vacía el historial.

**Hecho cuando: deshacer 5 pasos restaura la imagen exacta.** Cumplido, en el motor wasm y
en siril-cli.

## Pendiente: G6b, deshacer en la app

Editar no modifica la imagen paso a paso: cada vista previa se calcula desde la copia
`edicion-base.fit` con los ajustes actuales, y «Aplicar» desde `resultado.fit`. La imagen
abierta en Siril dura solo lo que una vista previa. Por eso **deshacer, para el usuario, es
volver a los ajustes anteriores**:
- «Deshacer» y «Rehacer» en Editar, con los últimos cambios (método, deslizadores, nitidez,
  ruido, color fotométrico);
- prueba: cinco cambios y cinco «Deshacer» dan la misma vista previa y el mismo
  `editado.fit`, bit a bit.

La pila de Siril sirve donde la imagen sí cambia paso a paso dentro del motor: guardar las
copias de la vista previa ya afinadas (nitidez, ruido), para que deshacer un cambio lento no
tenga que recalcularlo. Así se usaría en G6b, con los archivos de intercambio en el
almacenamiento del navegador.
