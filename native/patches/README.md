Parches sobre Siril, numerados y aplicados en orden (etapa C).

Formato: `0001-descripcion.patch`, generado con `git format-patch` dentro de `siril/`.

| Parche | Motivo | Bloque |
|---|---|---|
| 0001-gdk-pixbuf-opcional | gdk-pixbuf solo es obligatoria con GTK, JPEG XL o XISF | C1/C2 |
| 0002-backtrace-android | `backtrace()` existe en el NDK solo desde la API 33 (la app apunta a la 29) | C2 |
| 0003-shm-android | Android no tiene `shm_open`/`shm_unlink` | C2 |
| 0004-meson-android | Android se trata como Linux en meson.build | C2 |
| 0005-spcc-sin-libcurl | `siril_check_spcc_mirrors()` solo existe con libcurl | C2 |
| 0006-wave-ruta-larga | `io_wave.c` cortaba a 79 caracteres la ruta del `.wave` temporal: con un TMPDIR largo fallaban `wavelet`/`wrecons`. Fallo de Siril también en escritorio; candidato a enviarse a upstream | C4b |
