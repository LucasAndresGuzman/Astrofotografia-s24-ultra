# B10 · pixman, freetype y cairo

| Receta | Versión | Tiempo | Origen | Prueba de enlace |
|---|---|---|---|---|
| pixman | 0.46.4 | 23 s | cairographics.org, SHA-512 oficial comprobada | relleno sólido verificado |
| freetype | 2.13.3 | 8 s | SourceForge; firma sin clave accesible → suma fijada | `FT_Init_FreeType` |
| cairo | 1.18.4 | 17 s | cairographics.org, SHA-256 oficial comprobada | dibuja y guarda PNG + SVG |

Red: se añadieron `cairographics.org` y `www.freedesktop.org` (esta para B11) al entorno,
aprobado por el usuario.

## Configuración
- pixman con `a64-neon` (comprobado: "NEON A64 Intrinsic Support: YES").
- freetype sin harfbuzz (evita la dependencia circular; pango usa harfbuzz aparte), sin PNG,
  brotli ni bzip2; zlib del sistema.
- cairo: superficies imagen, PNG, SVG, PDF y PostScript; fuentes FreeType. **Sin fontconfig
  todavía**: B11 lo añadirá (pangocairo lo necesita) y cairo se recompilará.

## Prueba "dibuja un PNG" (`tools/test-cairo.sh`)
El mismo código fuente de cairo se compila para Linux y `native/deps/tests/cairo-png.c` dibuja
un gráfico (cielo, una estrella, una curva) en PNG y SVG, los dos formatos de `siril_plot.c`:
tamaño 320×200, estrella blanca (255,255,255) en (50,50), cielo oscuro, 525 píxeles de curva
verde y SVG válido → todo bien. El mismo programa está compilado para Android (ARM64).

## kplot
Ahora que hay cairo, `tools/test-subproyectos.sh` también compila kplot (subproyecto de Siril)
para Android y enlaza un programa que dibuja 50 puntos en una superficie cairo: ok.
(`kplot.h` necesita que antes se incluya `<sys/types.h>`; Siril ya lo hace.)

## Auditoría
`tools/auditar-prefijo.py`: 36 bibliotecas AArch64, todos los paquetes resueltos.
