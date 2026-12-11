# B7 · LibRaw 0.21.5

## Receta
- Autotools, 23 s. zlib (DNG deflate), JPEG (DNG con pérdida), lcms2; sin OpenMP (Siril hace
  su propio debayer) ni Jasper.
- Serie 0.21: la que usa Siril en Linux (Ubuntu 24.04 trae 0.21.2). Suma fijada en la
  primera descarga (libraw.org no publica firmas).
- `libraw.pc` corregido tras instalar: añade `-lz`, y cambia `-lstdc++` por
  `-lc++_static -lc++abi` (en Android `libstdc++` es un esbozo vacío; el runtime real es libc++).

## Prueba "lee un DNG" (`tools/test-libraw.sh`)
Sin emulador, la lectura se prueba así:
1. `tools/make-dng.py` genera un DNG mínimo pero válido (DNG 1.4, Bayer RGGB, 16 bits sin
   comprimir, negro 256, blanco 16383 como un sensor de 14 bits, 40 estrellas) y un JSON con los
   valores esperados.
2. El **mismo código fuente** de LibRaw se compila para Linux y
   `native/deps/tests/libraw-dng.c` (API C, la que usa Siril) abre y desempaqueta el DNG.
3. Se compara todo: es DNG, 512×384, patrón RGGB, negro 256, blanco 16383, 6 píxeles de
   control y la suma de los 196 608 píxeles → **todo coincide**.
4. El mismo programa está compilado para Android por la receta: ARM64, C++ estático, solo
   depende de libc, libm, libdl y libz del sistema.

## Para el usuario (opcional, más adelante)
Un DNG real del S24 Ultra (app Cámara en modo Pro con RAW, o Expert RAW) será la mejor prueba
cuando la app exista (etapa E/F). Los DNG de Samsung usan JPEG sin pérdida, que LibRaw
decodifica con su propio código.
