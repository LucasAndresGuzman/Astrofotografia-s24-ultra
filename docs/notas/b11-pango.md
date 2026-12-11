# B11 · fribidi, harfbuzz, expat, fontconfig y pango

| Receta | Versión | Sistema | Tiempo | Origen |
|---|---|---|---|---|
| fribidi | 1.0.16 | Meson | 7 s | GitHub, suma fijada |
| expat | 2.7.1 | CMake | 6 s | GitHub, suma fijada (firma sin clave accesible) |
| fontconfig | 2.15.0 | Meson | 8 s | freedesktop.org, suma fijada |
| harfbuzz | 11.2.1 | Meson (C++) | 95 s | GitHub, suma fijada |
| cairo | 1.18.4 | Meson | 22 s | recompilada **con fontconfig** |
| pango | 1.56.4 | Meson | 11 s | download.gnome.org, SHA-256 oficial comprobada |

Todas pasan su prueba de enlace. pango confirma en su configuración "Cairo is built with
FreeType and FontConfig support: YES", y `pangocairo`, `pangoft2` y `pangofc` están en el prefijo.

## Decisiones
- **fontconfig 2.15.0** en vez de 2.16: la 2.16 exige Meson ≥ 1.6 (el sistema trae 1.3.2) y
  pango pide ≥ 2.15. Busca fuentes en `/system/fonts`. Sin caché precompilada ni herramientas.
  En la app habrá que fijar `FONTCONFIG_FILE` (un `fonts.conf` propio) y una carpeta de caché
  escribible antes de llamar a pango (etapa D).
- **harfbuzz** solo con FreeType (sin glib, ICU, graphite ni cairo).
- `gperf` (herramienta del anfitrión que usa fontconfig) se instala desde
  `tools/build-siril-linux.sh`, que ejecuta el script del entorno en cada sesión nueva.

## Prueba de texto
`native/deps/tests/pango-texto.c` escribe "**Curva de luz** · M42" con `pango_cairo_create_layout`
y markup, como `siril_plot.c`. Para Android compila y enlaza. Este pango no se puede compilar
para Linux aquí (exige GLib ≥ 2.82 y el sistema trae 2.80), así que el programa se comprobó con
el pango del sistema (1.52): texto de 295×39 px, 2159 píxeles de tinta. En el teléfono se verá
de verdad cuando Siril dibuje su primer gráfico (etapa C).

## Correcciones en las herramientas
- **build-deps.sh**: un fallo de `meson setup` no detenía la receta (bash ignora `set -e`
  dentro de la condición de un `if`); solo se notaba después, en la prueba de enlace. Ahora cada
  paso de autotools/CMake/Meson comprueba su error.
- **auditar-prefijo.py**: tomaba como "bibliotecas propias" también las de los paquetes de
  `Requires` (harfbuzz dentro de harfbuzz-subset) y daba duplicados falsos. Ahora lee la línea
  `Libs:` del propio `.pc`. Resultado: 44 bibliotecas AArch64, todos los paquetes resueltos.

## Etapa B, ahora sí completa
Siril tiene todas sus dependencias obligatorias para Android salvo gdk-pixbuf, que se quitará
con un parche (0001) en C2.
