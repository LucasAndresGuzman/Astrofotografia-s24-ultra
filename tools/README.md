Scripts auxiliares: generación de datos de prueba, prueba en el teléfono vía adb.

- `build-paquete.sh` (C4): monta, verifica con readelf, autoprueba y empaqueta
  `build/paquete/siril-android-arm64.tar.gz`.
- `push-and-run.sh` (C4/C5): en el ordenador, copia el paquete al teléfono por adb, ejecuta
  `probar.sh` y trae el informe a `./informe-galaxy/`.
- `make-wcs.py`: FITS mínimo con WCS en M42 para probar `catsearch` (C3/C4).
- `testdata.py escena`: escena de las tomas para `native/runtime/generar-tomas.c` (C4).
- `test-qemu.sh` (C4b): ejecuta el paquete con qemu-user sobre el sistema real de Android 15
  (imagen oficial del emulador; cargador, bionic, mksh, toybox y awk). Necesita root.
- `lpunpack.py`: extrae particiones lógicas de una partición `super` de Android.
- `setup-emsdk.sh`, `emsdk-env.sh` (W1): Emscripten 7.0.5 para la versión HTML.
- `test-cross-wasm.sh` (W1): prueba del cross-file wasm32 en Node y en Chromium.
- `navegador.mjs` (W1): abre una página en Chromium sin interfaz y devuelve su consola.
