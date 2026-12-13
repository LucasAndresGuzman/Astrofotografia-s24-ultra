# Dependencias para Android (etapa B)

```bash
native/deps/build-deps.sh lcms2 libjpeg-turbo   # compila (y sus DEPENDS)
native/deps/build-deps.sh --list                # estado de cada receta
native/deps/build-deps.sh -f lcms2              # forzar recompilación
```

- `recipes/<nombre>.sh`: versión, URL, SHA-256, sistema (autotools / cmake / meson),
  dependencias y una prueba de enlace opcional. Formato completo en la cabecera de `build-deps.sh`.
- `patches/<nombre>/*.patch`: parches que se aplican al extraer (entran en la huella de la receta).
- Se instala en `prefix/arm64-v8a/` como **bibliotecas estáticas con -fPIC**, que luego se
  enlazan dentro de un único `libsiril.so`.
- `cache/`, `src/` y `prefix/` no se suben a git; los registros quedan en `build/deps/arm64-v8a/`.

## WebAssembly (versión HTML, etapa W)

```bash
source tools/emsdk-env.sh          # opcional: build-deps.sh lo carga solo
native/deps/build-deps.sh -a wasm32 libtiff lcms2 ...
```

- Prefijo: `native/deps/prefix/wasm32`. zlib se compila con la receta `zlib.sh` (en Android
  es la del sistema y `build-deps.sh` omite esa receta).
- Ajustes de un destino: `recipes/wasm32/<receta>.sh` se carga después de la receta base
  (p. ej. `WITH_SIMD=OFF` en libjpeg-turbo) sin cambiar la huella de las recetas de Android.
- La prueba de cada receta se enlaza y además se ejecuta con Node.
- Parches de un destino: `patches/wasm32/<receta>/*.patch`, después de los comunes (p. ej. los
  de glib y el de pango para Emscripten, y el de cfitsio que da a cada archivo un
  búfer stdio de 1 MB para que OPFS no vaya a operaciones de 2880 bytes, W11b).
- Todo se compila con `-pthread` (hilos reales; Siril los necesita) y el C++ con
  `-fwasm-exceptions` (si no, un `throw` aborta), con lo que setjmp/longjmp también van en
  modo wasm (`-sSUPPORT_LONGJMP=wasm` en todo). wasm-ld exige que todos los objetos coincidan.
  Esas banderas entran en la huella: cambiarlas recompila todo wasm32.
- `recipe_test_run` (solo wasm32): prueba propia, p. ej. LibRaw lee un DNG con `-sNODERAWFS=1`.
- Punteros a función que abortan en wasm (distinto número de argumentos o de tipos wasm):
  `tools/avisos-casts.py build/deps/wasm32/<receta>/compile_commands.json > avisos.log`
  recompila (solo sintaxis) con `-Wcast-function-type` y `tools/casts-wasm.py avisos.log`
  deja los peligrosos. No ve los que pasan por `void (*)(void)` (`G_CALLBACK`): esos solo
  los destapa la prueba en Node.
- Fuentes en wasm (W6): fontconfig busca en `/fuentes` y guarda la caché en `/tmp/fontconfig`;
  la configuración se da con `FONTCONFIG_FILE`. En Node las pruebas pasan variables de entorno
  con `--pre-js native/deps/tests/entorno-node.js` (Emscripten no hereda `process.env`).
