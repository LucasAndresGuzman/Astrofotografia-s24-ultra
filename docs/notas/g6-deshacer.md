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

## G6b: «Deshacer» y «Rehacer» en Editar

Editar no modifica la imagen paso a paso: cada vista previa se calcula desde una copia
reducida (`edicion-base.fit`) con los ajustes actuales, y «Aplicar» desde `resultado.fit`.
La imagen abierta en Siril dura solo lo que una vista previa. Por eso **deshacer, para el
usuario, es volver a los ajustes anteriores**, y lo que se apila son ajustes, no imágenes.

- **`PilaAjustes`** (`web/app/historial.js`, sin DOM): una copia de `{metodos, valores,
  calibracion}` por cada cambio terminado (al soltar un deslizador o pulsar un botón; mientras
  se arrastra no se anota). Recuerda los últimos 50. Un cambio nuevo borra lo que había para
  rehacer. Si se cancela la nitidez o el ruido de la vista previa, el paso se sustituye (y se
  funde con el anterior si queda igual): lo cancelado no se puede «rehacer».
- **Botones** «↶ Deshacer» y «↷ Rehacer» bajo la vista previa (en el escritorio, en la tarjeta
  fija de arriba), con Ctrl+Z, Ctrl+Mayús+Z y Ctrl+Y. El título dice qué tarjetas cambian
  («Deshacer: Ruido»). Desactivados mientras se aplica.
- La pila sigue si se sale de Editar y se vuelve al mismo proyecto con los mismos ajustes; con
  otro proyecto empieza de cero.

### Por qué no la pila de Siril para las copias

El plan era usar la pila de Siril (G6a) para guardar las copias ya afinadas, para que deshacer
un cambio lento (nitidez, ruido, PCC) no lo recalcule. No encaja: cada vista previa hace
`load` de la copia, y `load` vacía la pila. Habría que dejar una imagen abierta en el motor
entre vistas previas, y el motor se comparte con el resto de la app. En su lugar, **las copias
reducidas ya preparadas se guardan como archivos**: las 4 últimas (`edicion-base.fit`,
`edicion-base-2.fit`…, unos 8 MB cada una a 1024 px, en el disco del navegador, no en memoria),
cada una con su clave (PCC, nitidez y ruido). Volver a unos ajustes cuya copia está guardada
solo recalcula la vista previa (fondo, estirado, color y curvas, menos de un segundo). Si se
vuelve a procesar el proyecto (otra fecha de `resultado.fit`), las copias se descartan.

La pila de Siril queda para cuando una pantalla trabaje paso a paso sobre la imagen abierta.
Sus archivos de intercambio siguen en `/tmp` (memoria) en wasm.

### Prueba

En `tools/test-historial-web.sh` (también en CI), con el motor de la app en Chromium y la
imagen de referencia de A4 como resultado de un proyecto:

| Comprobación | Resultado |
|---|---|
| Cinco cambios: fondo automático, nitidez Wiener, ruido Suave, estirado asinh, saturación | cada uno cambia la vista previa |
| Cinco «Deshacer» seguidos (sin esperar) | el mismo JPEG de la vista previa, bit a bit |
| «Aplicar» después | el mismo `editado.fit`, píxeles bit a bit |
| Copias rehechas al deshacer | ninguna (3 en total: sin nada, con Wiener, con Wiener y Suave) |
| Cinco «Rehacer» | la vista previa y el `editado.fit` de los cinco cambios, bit a bit |
| Deshacer 3 y un cambio nuevo | la vista previa del cambio 2; ya no hay nada que rehacer |
| Salir de Editar y volver | se puede seguir deshaciendo |

El `editado.fit` se compara por los píxeles: la cabecera lleva la fecha de guardado.

En las capturas (motor simulado): 17 cambios en el recorrido de Editar; «Deshacer» vuelve a
Ruido Media con más detalle cargando la copia guardada (`load edicion-base-2`, sin `denoise`),
y Ctrl+Mayús+Z la quita otra vez. Captura nueva `*-editar-deshacer`.

**Hecho cuando: deshacer 5 pasos restaura la imagen exacta.** Cumplido: en el motor (G6a,
wasm y siril-cli) y en la app (G6b: la vista previa y `editado.fit`, bit a bit). **G6
completo.**
