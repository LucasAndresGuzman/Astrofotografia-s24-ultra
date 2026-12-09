# B2 · libffi, pcre2 y proxy-libintl

| Receta | Versión | Sistema | Tiempo | .pc | Prueba de enlace |
|---|---|---|---|---|---|
| libffi | 3.4.6 | autotools | 9 s | `libffi.pc` | `ffi_call` de una suma |
| pcre2 | 10.44 | autotools | 13 s | `libpcre2-8.pc` | `pcre2_compile` |
| proxy-libintl | 0.4 | Meson | 4 s | `intl.pc` (generado) | `gettext` |

## Decisiones
- **pcre2 sin JIT y solo 8 bits**: es lo único que glib usa; GRegex no es crítico para Siril y
  así no se pide memoria ejecutable en Android.
- **proxy-libintl** en lugar de GNU gettext: Android no trae libintl y GLib recomienda este
  sustituto mínimo (devuelve el texto sin traducir). La traducción de la app se hará en
  Android (recursos `strings.xml`), no con gettext.
- proxy-libintl no instala `.pc`; la receta genera `intl.pc` con `-DG_INTL_STATIC_COMPILATION`.

## Fuentes git
Las descargas `github.com/.../archive/...` (redirigen a `codeload.github.com`) están bloqueadas
por la red del entorno, pero `git clone` funciona. `build-deps.sh` acepta ahora
`GIT_URL` + `GIT_REF` + `GIT_COMMIT` (hash completo de 40 caracteres): clona la etiqueta,
comprueba que apunta exactamente a ese commit y, si no, borra el clon y se detiene (probado).
Alternativa si se prefiere tarball: permitir `codeload.github.com` en el entorno.
