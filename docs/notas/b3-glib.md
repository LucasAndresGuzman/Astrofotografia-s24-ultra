# B3 · GLib 2.82.5

## Resultado
- Compila en 31 s sin parches. Suma SHA-256 comprobada contra la oficial de download.gnome.org.
- Instala `libglib-2.0.a`, `libgobject-2.0.a`, `libgio-2.0.a`, `libgmodule-2.0.a`,
  `libgthread-2.0.a` (+ `libgirepository-2.0.a`, no se usará) y los `.pc`, incluido `gio-unix-2.0`
  que Siril exige.
- Prueba de enlace: GRegex, GFile y GObject contra `gio-unix-2.0 gobject-2.0` (estático).

Dependencias detectadas por Meson:

| Dependencia | De dónde |
|---|---|
| libffi 3.4.6, pcre2 10.44, intl | prefijo (B2) |
| iconv | bionic (Android ≥ 28) |
| zlib 1.3.0.1 | sistema de Android (NDK) |
| threads, posix_spawn | bionic |

`pkg-config --libs --static gio-unix-2.0` →
`-lgio-2.0 -lz -lgobject-2.0 -lffi -lgmodule-2.0 -lintl -lglib-2.0 -latomic -lm -pthread -lpcre2-8`

## Cambios de apoyo
- Las opciones comunes del cross-file (`-fPIC`, páginas de 16 KB) pasan a constantes
  (`common_args`, `common_link_args`). El cross-file que genera `build-deps.sh` las amplía con
  `-I`/`-L` del prefijo; hacía falta porque GLib busca libintl con el compilador, no con pkg-config.
- `-Dwrap_mode=nofallback`: Meson no intenta descargar subproyectos; si falta algo, falla.

## Pendiente para cuando corra en el teléfono (etapa D)
No se puede ejecutar aquí (no hay emulador). Puntos conocidos de GLib en Android a resolver al
iniciar la biblioteca desde JNI:
- `HOME`, `TMPDIR` y `XDG_*` no existen en una app: fijarlos con `setenv` a las carpetas de la
  app (`filesDir`, `cacheDir`) antes de la primera llamada a GLib.
- GIO no cargará módulos (no hay `gio/modules`); Siril solo usa archivos locales, así que basta.
