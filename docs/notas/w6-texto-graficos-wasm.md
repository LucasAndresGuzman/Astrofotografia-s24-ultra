# W6 · Texto y gráficos para wasm32 (2026-12-13)

**Hecho cuando:** pangocairo dibuja un PNG con texto en Node. ✅

```
pango 1.56.4: texto de 298x38 px
salida.png: 400x80, 1774 píxeles oscuros
PNG ok
```

Las 8 bibliotecas (pixman, freetype, fribidi, expat, harfbuzz, fontconfig, cairo, pango)
compilan con las recetas de Android más ajustes en `native/deps/recipes/wasm32/`, y su prueba
se ejecuta en Node. En total, 23 recetas wasm32.

## Ajustes por biblioteca

| Biblioteca | Ajuste wasm32 |
|---|---|
| pixman | Sin rutas de ensamblador (NEON, SSE…): pixman no tiene SIMD para wasm, usa C genérico. |
| harfbuzz | La prueba nombra el runtime C++ de Emscripten (`-lc++ -lc++abi`). |
| fontconfig | Fuentes en `/fuentes`, caché en `/tmp/fontconfig`, sin carpetas extra del sistema. |
| cairo | La prueba escribe de verdad PNG y SVG (`-sNODERAWFS=1`); se comprueba el píxel de la «estrella». |
| pango | Parche de firmas (abajo). La prueba usa una configuración de fontconfig propia con una sola fuente libre (DejaVu Sans) y se comprueba el PNG. |

Las pruebas de pixman y fontconfig usaban `NULL` sin `<stddef.h>` (en Android lo traía otro
header). Corregido en la receta base; recompiladas para Android y ejecutadas con qemu (rc=0).

Herramientas nuevas:
- `tools/comprueba-png.py`: lee un PNG solo con zlib y comprueba el tamaño, el color de un
  píxel y la cantidad de «tinta» (píxeles oscuros).
- `tools/fuente-prueba.py`: busca una fuente libre del sistema para las pruebas.
- `native/deps/tests/entorno-node.js`: `--pre-js` que copia variables (`FONTCONFIG_FILE`…)
  al programa: Emscripten no hereda `process.env` en Node.
- `tools/avisos-casts.py`: recompila (solo sintaxis) un `compile_commands.json` con
  `-Wcast-function-type`, para pasarle después `tools/casts-wasm.py`.

## Fallo de W4 descubierto: `g_list_free_full` abortaba en wasm

Pango falló al arrancar con «function signature mismatch» en `type_iface_vtable_iface_init_Wm`:
sus `iface_init` reciben 1 argumento y GLib los llama con 2. `tools/casts-wasm.py` no lo había
avisado porque **ignoraba los avisos de clang que llevan `(aka ...)`**, que son la mayoría.
Corregido el script, en GLib aparecen 113 casts sospechosos (en W4 salieron 6). Clasificados:

- **Inofensivos**: los `GSourceFunc` que el despachador vuelve a convertir al tipo real, la
  ordenación de listas (ya con adaptador de 0003), `gclosure.c` (solo guarda el puntero), y
  el código de pruebas de GLib.
- **No se usan en la web**: D-Bus, portales, GIRepository, bookmarks, monitor de volúmenes.
- **Reales** → parche nuevo `patches/wasm32/glib/0004-destruccion-y-notify.patch`:
  - `g_list_free_full`, `g_slist_free_full`, `g_queue_free_full`, `g_queue_clear_full` y
    `g_async_queue_unref` pasaban el `GDestroyNotify` a `*_foreach` como `GFunc`. Comprobado
    en Node: `g_list_free_full(l, g_free)` abortaba. Siril los usa por todas partes.
  - `g_object_add/remove_weak_pointer`, `g_object_watch_closure`, `GTypeModule`,
    `g_source_set_closure` y `g_cancellable_connect`.

La prueba de la receta glib ahora llama a los `*_free_full` y a un weak pointer (también en
Android: recompilada y ejecutada con qemu, rc=0).

Pango: 12 casts peligrosos → `patches/wasm32/pango/0001-punteros-a-funcion.patch`
(6 `iface_init` de un argumento, 5 `foreach` con función de liberar → `*_free_full`, y
`pango_attribute_copy` como `GCopyFunc`). Tras el parche: 0.

## Prueba en Android con qemu

El pango de Android nunca se había ejecutado. Con qemu sobre el sistema de Android 15 (que
trae `/system/fonts`), escribe el mismo título y la negrita sale de verdad (en la prueba
wasm sale normal: solo se le da DejaVu Sans normal).

## Incidente corregido

Al recompilar Android pasando la lista entera de recetas se compiló también la receta zlib,
que es solo para wasm32, y se instaló en el prefijo de Android encima de la del sistema. Se
compiló la última, así que no afectó a ninguna otra. Se borró lo instalado (según
`install_manifest.txt`) y `build-deps.sh` ahora omite zlib fuera de wasm32.

## Pendiente para W7 y siguientes

- **Siril**: mismo análisis (`avisos-casts.py` + `casts-wasm.py`) sobre su
  `compile_commands.json`. Además, los manejadores de señal conectados con `G_CALLBACK` no los
  ve ninguna herramienta: solo la ejecución.
- **Fuentes en la página (W9)**: copiar al sistema de archivos virtual una fuente libre
  normal y negrita (DejaVu Sans y DejaVu Sans Bold) en `/fuentes`, y un `fonts.conf` mínimo
  (`FONTCONFIG_FILE`). Primera carga de fontconfig: medir el tiempo de crear la caché.
