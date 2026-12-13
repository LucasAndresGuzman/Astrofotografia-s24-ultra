# W4 · GLib para wasm32

Fecha: 2026-12-12. `native/deps/build-deps.sh -a wasm32 libffi pcre2 proxy-libintl glib`.

## Resultado (Hecho cuando: gobject y gio enlazan; prueba mínima en Node)

| Receta | Versión wasm32 | Ajuste | Prueba en Node |
|---|---|---|---|
| libffi | **3.8.3** (Android sigue en 3.4.6) | `recipes/wasm32/libffi.sh` | OK (`ffi_call` de una suma) |
| pcre2 | 10.44 | — | OK |
| proxy-libintl | 0.4 | — | OK |
| glib | 2.82.5 | 3 parches en `patches/wasm32/glib/` | OK, prueba nueva (abajo) |

Nueva prueba de glib (receta base, vale para los dos destinos): GRegex, **un hilo real**
(`g_thread_new` + `g_thread_join`), **una señal con el marshaller genérico** (GObject llama al
manejador a través de libffi), escribir y leer un archivo con GIO, y `sizeof(gsize) ==
sizeof(size_t)`. En Android pasa con qemu sobre el bionic de Android 15 (rc=0).

Se instalan glib, gobject, gio, **gio-unix-2.0** (Siril lo exige), gmodule y gthread.

## libffi: versión nueva solo para wasm

El puerto wasm32 de libffi 3.4.6 usa funciones internas de Emscripten (`$generateFuncType`,
`$uleb128Encode`) que ya no existen en 7.0.5 y el enlace falla. Desde la 3.5 el puerto
(`src/wasm`) construye esos módulos por su cuenta. La 3.8.3 se usa solo en wasm32 (ajuste por
destino), así Android no cambia. Etiqueta v3.8.3 = commit 0051b11c; no hay suma oficial
publicada, la de la receta es la del tarball descargado de la página de releases.

## Meson no encontraba libintl (también afectaba a Android)

Con `prefer_static = true` (añadido en `prefix.ini` después de B3), `dependency('intl')` busca
`libintl.a` solo en las carpetas propias del compilador, no en las `-L` del prefijo. En Android
no se había visto porque glib no se había vuelto a compilar desde entonces. Arreglo:
`-Dprefer_static=false` solo para glib. El prefijo solo tiene `.a` y las dependencias de glib
no arrastran otras, así que el enlace no cambia. glib se recompiló también para Android.

## Hilos: todo wasm32 con -pthread (adelantado de W11)

Sin `-pthread`, `pthread_create` de Emscripten falla (comprobado: rc=3) y `g_thread_new` aborta.
Siril ejecuta los comandos en hilos de GLib, así que no hay versión útil sin hilos. wasm-ld
exige que **todos** los objetos se compilen con `-pthread` (atomics + bulk-memory) en cuanto
uno lo pide, y glib lo pide. Por eso `build-deps.sh` compila ya todo wasm32 con `-pthread`
(autotools, CMake, Meson y la prueba). Las banderas entran en la huella, y se recompilaron las
13 recetas (unos 6 minutos). En Node funciona sin más. En el navegador hará falta aislamiento
entre orígenes (COOP/COEP) para `SharedArrayBuffer`: queda en W11.

Encontrado de paso un fallo de W2: tras el `case` de destinos, `build-deps.sh` volvía a fijar
las banderas de Android, y wasm32 recibía `-fPIC` y `-Wl,-z,max-page-size=16384` (inofensivo
pero incorrecto). Quitado.

## Parches de glib para Emscripten

GLib no soporta Emscripten de serie (ni siquiera la 2.90). `build-deps.sh` admite ahora parches
por destino (`patches/<abi>/<receta>/`), así Android no cambia.

1. **`0001-emscripten.patch`** (propio):
   - Las comprobaciones de `meson.build` "para gcc o clang" no reconocían el compilador
     `emscripten` (que es clang). Sin ellas, `gsize` salía `unsigned int` y en wasm32 `size_t`
     es `unsigned long`: clang rechaza los punteros a función mezclados (error en
     `gcompletion.c`) y el ABI de glib quedaba mal.
   - Emscripten no tiene `res_query()`: GIO no hace consultas DNS de registros (Siril no las usa).
2. **`0002-punteros-a-funcion.patch`**: en WebAssembly una llamada indirecta con un número de
   argumentos distinto del de la función aborta ("function signature mismatch"). En nativo
   funciona, aunque sea comportamiento indefinido. GObject llama a `class_init`,
   `instance_init` e `iface_init` con dos argumentos, y muchas están definidas con uno,
   incluidas las que generan las macros `G_DEFINE_TYPE` y `G_IMPLEMENT_INTERFACE` de
   `gtype.h`. Sin este parche falla el primer `g_object_new`. Origen: commit "Fix function
   pointer cast issues" de Kleis Auke Wolthuizen (rama wasm-vips-2.82.2 de
   github.com/kleisauke/glib, la que usa wasm-vips), aplicado sobre 2.82.5. Cuatro prototipos
   se rehicieron a mano porque el contexto difería. No se tomó el resto de esa rama: quita
   gio-unix y GRegex, que Siril usa.
3. **`0003-comparadores-y-notify.patch`** (propio): casos que el 0002 no cubre porque la
   función se guarda como `GFunc` y luego se llama como `GCompareDataFunc` (3 argumentos)
   aunque sea un `GCompareFunc` (2): `g_list`/`g_slist_insert_sorted` y `_sort`,
   `g_array_sort`, `g_ptr_array_sort` y `g_tree_new`. Ahora pasan por un adaptador que recibe
   la función en `user_data`, y vale igual en nativo. También dos `strcmp` en GTree de GIO y
   dos `GClosureNotify` de un argumento. El primero apareció en la prueba (`g_file_new_for_path`
   → `g_io_extension_point_implement` → `g_list_insert_sorted`).

### Herramienta para encontrar estos casts: `tools/casts-wasm.py`

Compilando glib con `-Wcast-function-type`, clang da 99 avisos distintos; la mayoría solo
cambian el tipo de puntero, que en wasm da igual. El script se queda con los que cambian el
número de argumentos o sus tipos wasm (i32/i64/f32/f64): en glib quedan 6, los seis
corregidos en 0003.

> **Corrección (W6):** el script ignoraba los avisos que clang escribe con `(aka ...)`, que
> son la mayoría. Corregido, en glib salen 113 casts; los que se pueden ejecutar fuera de
> D-Bus (entre ellos `g_list_free_full`, que fallaba) se arreglan en el parche 0004. Ver
> `docs/notas/w6-texto-graficos-wasm.md`.

No ve los casts que pasan por `void (*)(void)`
(`G_CALLBACK`, `G_SOURCE_FUNC`) ni las funciones guardadas como `GFunc`: esos solo los destapa
ejecutar.

## Riesgos para los bloques siguientes

- **Consumidores de GLib** (pango, cairo-gobject, Siril): los mismos patrones darán el mismo
  fallo en wasm. Los más probables:
  - `(GClosureNotify) g_free` en `g_signal_connect_data`.
  - `g_list_foreach (l, (GFunc) g_free, NULL)` (debe usarse `g_list_free_full`).
  - `iface_init` de un argumento con `G_IMPLEMENT_INTERFACE`. (Se creía que con 0002 era
    error de compilación; no lo es, el macro sigue haciendo el cast. Corrección de W6.)
  - Manejadores de señal con menos argumentos que la señal.

  Plan: pasar `tools/casts-wasm.py` por el registro de compilación de cada uno y corregir
  con parches; después, la prueba en Node.
- El marshaller genérico de GObject depende de libffi wasm: probado con una señal
  (int, int → int).
