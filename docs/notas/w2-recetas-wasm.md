# W2 · Recetas para wasm32

Fecha: 2026-12-12. `native/deps/build-deps.sh -a wasm32 receta...` compila las dependencias
para WebAssembly con las mismas recetas que Android.

## Cambios en build-deps.sh

- Opción `-a/--abi` (`arm64-v8a` por defecto, o `wasm32`). Cada destino define sus
  herramientas: compiladores (emcc/em++/emar), `--host` de autotools
  (`wasm32-unknown-emscripten`), toolchain de CMake (`Emscripten.cmake` + Node como emulador)
  y cross-files de Meson (W1). Prefijo: `native/deps/prefix/wasm32`.
- **Ajustes por destino**: `recipes/<abi>/<receta>.sh` se carga después de la receta base y
  entra en su huella. Así los cambios para wasm no invalidan lo ya compilado para Android.
- **zlib**: en Android es la del sistema; en wasm32 la receta nueva `zlib.sh` (1.3.1, tarball de
  la página de releases de GitHub, suma verificada) se compila antes que las demás. El "port"
  de Emscripten no sirve aquí: su descarga (archivo de etiqueta de GitHub) da 403 en esta red.
- **config.sub**: si el de un paquete no conoce "emscripten" (lcms2), se usa el del sistema.
- **Verificación**: las bibliotecas deben ser objetos WebAssembly (`\0asm`), y el programa de
  prueba de cada receta, además de enlazarse, **se ejecuta en Node**. En Android solo se podía
  enlazar.

## Resultado (Hecho cuando: bibliotecas en el prefijo wasm32 con su prueba mínima)

| Receta | Versión | Ajuste wasm32 | Prueba en Node |
|---|---|---|---|
| zlib | 1.3.1 | receta nueva (solo wasm32) | OK (comprime y descomprime) |
| libpng | 1.6.47 | — | OK |
| libjpeg-turbo | 3.1.0 | `WITH_SIMD=OFF` (si no, elegía el SIMD x86 MMX/AVX2) | OK |
| libtiff | 4.7.0 | — | OK (deflate y JPEG configurados) |
| lcms2 | 2.16 | config.sub del sistema | OK (perfil sRGB) |
| yyjson | 0.10.0-9ddba00 | — | OK, tras corregir la prueba (abajo) |

## Fallo encontrado: la prueba de yyjson estaba mal

Pasaba longitud 27 a `yyjson_read` para un JSON de 26 caracteres: leía también el nulo final y
fallaba. En Android la prueba solo se enlazaba, nunca se ejecutaba, y no se había visto.
Corregida en la receta base (con `strlen`), así que yyjson se recompiló también para Android.

Comprobación cruzada: las pruebas ARM64 de yyjson, libpng, libjpeg-turbo, libtiff y lcms2 se
ejecutaron con qemu sobre el bionic de Android 15 (raíz de C4b): todas devuelven 0.
Idea para más adelante: que `build-deps.sh` ejecute también las pruebas de Android con qemu
cuando esté disponible.

Nota: el registro de qemu en binfmt_misc no sobrevive a un reinicio de la máquina;
`tools/test-qemu.sh` lo vuelve a registrar cuando hace falta.
