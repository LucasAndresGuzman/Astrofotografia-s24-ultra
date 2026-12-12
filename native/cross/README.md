# Cross-files de Meson para Android

- `ndk-r27d.ini`: solo la ruta del NDK (`/opt/android-sdk/ndk/27.3.13750724`).
  Si tu NDK está en otro lugar, usá una copia con la ruta cambiada.
- `android-arm64-v8a.ini`: compiladores, opciones y máquina destino (API 29).

Siempre se pasan los dos, en ese orden:

```bash
meson setup build/x --cross-file native/cross/ndk-r27d.ini \
                    --cross-file native/cross/android-arm64-v8a.ini
```

Prueba: `tools/test-cross.sh` (compila `test/` y revisa el resultado con readelf).

# Cross-files de Meson para WebAssembly (versión HTML, etapa W)

- `emsdk-7.0.5.ini`: solo la ruta de emsdk (`/opt/emsdk`, ver `tools/setup-emsdk.sh`).
- `wasm32-emscripten.ini`: emcc/em++, máquina destino wasm32, ejecución con Node.

```bash
source tools/emsdk-env.sh
meson setup build/x --cross-file native/cross/emsdk-7.0.5.ini \
                    --cross-file native/cross/wasm32-emscripten.ini
```

Prueba: `tools/test-cross-wasm.sh` (compila `test-wasm/` y lo ejecuta en Node y en Chromium).
