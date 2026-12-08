# A3 · Siril sin interfaz en Linux (referencia)

Fecha: 2026-12-08 · Siril `1.5.0-f33c0b2` · Ubuntu 24.04 · 4 núcleos

## Resultado

- `tools/build-siril-linux.sh` configura y compila `siril-cli` sin GTK.
- Compilación: 292 pasos en 44 s, 0 errores, 14 avisos. Binario de 8,5 MB.
- `siril-cli --version` → `siril 1.5.0-f33c0b2`. Un script mínimo (`requires`, `setcpu`, `get -a`) termina en 11 ms.

## Opciones de Meson usadas

`-Dgtk=false -Dlibjxl=false -Dlibheif=false -DlibXISF=false -Dffms2=false -Dffmpeg=false -Dlibgit2=false -Dcriterion=false`

Ojo: la opción es `libXISF` (con mayúsculas), no `libxisf`.

## Hallazgos que afectan al port a Android

1. **cairo, pango, pangocairo y gdk-pixbuf son obligatorios aunque no haya GTK.** Los usan
   `io/siril_plot.c` (gráficas) y `io/ser.c`, que están en el núcleo. Para Android hay dos caminos:
   compilarlas con el NDK (pesado: pango arrastra harfbuzz, fribidi y fontconfig) o un parche que
   las haga opcionales y desactive las gráficas. **Decisión pendiente para la etapa B/C**; se
   recomienda el parche, porque la app dibuja sus propias gráficas en Compose.
2. **Subproyectos incluidos en Siril**: wcslib, healpix_cxx, htmesh, kplot, librtprocess y yyjson.
   No hace falta compilarlos aparte para Android (eso simplifica los bloques B4 y B6).
3. **`libsiril.a` ya existe como destino de compilación** separado de `main-cli.c`: buena base
   para el bloque D1 (`libsiril.so`).
4. **Modo tuberías (`siril-cli -p`)**: recibe comandos y emite log y progreso por *named pipes*.
   Alternativa para la primera versión del puente en Android: ejecutar siril-cli como proceso y
   hablarle por tuberías, antes de invertir en JNI. Evaluar en el bloque D3.
5. Aviso inofensivo: «Locale directory /usr/local/share/locale/ not found» (no se instalaron
   traducciones). En Android habrá que fijar la ruta de *locale* o desactivar gettext.
