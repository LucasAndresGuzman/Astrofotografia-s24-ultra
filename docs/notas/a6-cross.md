# A6 · Toolchain Meson para Android

## Qué se hizo
- `native/cross/ndk-r27d.ini` + `native/cross/android-arm64-v8a.ini`. Meson no lee variables
  de entorno en los cross-files, así que la ruta del NDK va en un archivo aparte de constantes.
- Proyecto de prueba `native/cross/test/`: ejecutable C (libm + pthread + API de Android) y
  biblioteca compartida C++17 (std::thread, std::vector, std::string).
- `tools/test-cross.sh` compila y verifica con `llvm-readelf`.

## Resultado
| Comprobación | hola | libholacpp.so |
|---|---|---|
| ELF64 AArch64 | ok | ok |
| Tipo DYN (PIE / compartida) | ok | ok |
| Nota `.note.android.ident`: API 29, NDK r27d | ok | ok |
| Segmentos LOAD alineados a 16 KB | ok | ok |
| Sin dependencia de libc++_shared | ok | ok |
| Intérprete `/system/bin/linker64` | ok | — |

## Decisiones
- **Páginas de 16 KB** (`-z max-page-size=16384`): Google Play las exige para apps nuevas que
  apunten a Android 15+; mejor fijarlo desde el principio que corregir todas las dependencias después.
- **libc++ estática** (`-static-libstdc++`): Siril usa C++ (librtprocess, healpix, OpenCV). Si
  luego hay varias `.so` con C++ en la app, se cambiará a `libc++_shared.so` empaquetada (decidir en D).
- `pkg_config_libdir = ''`: impide que pkg-config encuentre bibliotecas del anfitrión (x86-64).
  Las recetas de la etapa B lo apuntarán al prefijo arm64-v8a.
- `needs_exe_wrapper = true`: los binarios no se pueden ejecutar aquí (no hay emulador ni linker
  de Android), así que Meson no intentará correr pruebas.

## Pendiente
- Ejecutar `hola` en el S24 Ultra (opcional, por adb) llegará en C, con siril-cli completo.
- La CI no compila todavía para Android; se añadirá cuando haya dependencias (etapa B).
