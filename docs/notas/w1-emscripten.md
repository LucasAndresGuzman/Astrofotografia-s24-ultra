# W1 · Emscripten y cross-file (versión HTML)

Fecha: 2026-12-12. Primer bloque de la etapa W (Siril en WebAssembly), añadida antes de C5.

## Decisiones del usuario (2026-12-12)

1. La versión HTML se hace **ahora**, antes de la prueba en el Galaxy (C5).
2. **Una sola interfaz HTML** para la web y para la app: la app Android la mostrará en una
   WebView con el motor nativo detrás (puente JNI expuesto a JavaScript con la misma API que el
   Web Worker de la web). Cambios en docs/plan.md: etapa W nueva (W1-W12) y notas en D y E
   (pantallas HTML en vez de Compose; capturas con Playwright en vez de Roborazzi).

## Lo hecho

- `tools/setup-emsdk.sh` + `tools/emsdk-env.sh`: emsdk **7.0.5** (el recomendado hoy;
  emscripten-releases `0c579737e35d`, clang 24) en `/opt/emsdk`. Descarga de github.com y
  storage.googleapis.com, permitidos.
- `native/cross/emsdk-7.0.5.ini` (ruta) + `native/cross/wasm32-emscripten.ini` (emcc/em++,
  `system = 'emscripten'`, `cpu_family = 'wasm32'`, bibliotecas estáticas, `pkg_config_libdir`
  vacío como en Android y `exe_wrapper = 'node'` para que Meson pueda ejecutar pruebas).
- `native/cross/test-wasm/`: C + C++ (libc++), matemáticas y archivos en el sistema de
  archivos en memoria de Emscripten.
- `tools/navegador.mjs`: abre una URL en Chromium sin interfaz (Playwright ya instalado) y
  devuelve la consola; termina bien con un texto final y mal con "FALLO", un error de página
  o tiempo agotado. Servirá para todas las pruebas de la etapa W.
- `tools/test-cross-wasm.sh`: compila, `meson test` en Node y la misma salida en Chromium
  servido por HTTP (como en la web).

## Resultado (Hecho cuando: el programa corre en Node y en Chromium)

```
== Node v22.23.5                      == Chromium 158.0.8127.88
hola desde wasm32: sizeof(void*)=4    (idéntico)
matemáticas: 0.9012907729             (idéntico, y también igual que glibc nativo)
archivos: OK                          (idéntico)
C++: 10009                            (idéntico)
FIN OK
```

## Sondeos para bloques posteriores

- **OpenMP**: `emcc -fopenmp` compila y el programa de prueba muestra 4 hilos. Hay que ver en
  W7/W11 si son hilos reales (pthreads) y qué exige en el navegador (aislamiento COOP/COEP).
  Si no, Siril se compila sin OpenMP al principio, como estaba previsto.
- **Memoria de 64 bits (wasm64)**: `emcc -m64` compila; en Chromium 158 un `malloc` de 5 GB
  funciona (con wasm32 el techo es 4 GB). En Node exige la versión 24 (aquí hay la 22), así que
  las pruebas de Node se harán en wasm32 y wasm64 se decidirá en W11 con medidas reales.
  En el Chrome del teléfono el límite real lo pondrá la memoria por pestaña.
