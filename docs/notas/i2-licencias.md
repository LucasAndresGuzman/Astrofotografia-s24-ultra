# I2 · Licencias y créditos (2026-12-27)

Pantalla **Acerca de** (`#/acerca`), desde Ajustes → Licencias y créditos y desde el pie: qué es ASTRO,
que no es una versión oficial de Siril, quién hace Siril y cómo citarlo, dónde está el código (en el
sitio publicado, el commit exacto) y la licencia de los 48 componentes que lleva la app.

## Cómo se arma

`tools/licencias.py` copia los textos **de las fuentes de cada componente**, sin reescribirlos, a
`web/app/licencias/<id>.txt` (unos 750 KB; la página pide cada uno al desplegarlo) y genera la lista
`web/app/licencias.js` con las versiones de las recetas. Están en el repositorio porque en CI las
dependencias salen de una caché y no están sus fuentes.

`--comprobar` (lo corre `tools/test-proyectos.sh`, también en CI) falla si algo no está al día o si hay
algo sin declarar. Mira:

1. las recetas de `native/deps/recipes`;
2. los subproyectos de Siril;
3. los archivos de `siril/src` con copyright de otros (98);
4. las bibliotecas de la orden de enlace del motor (42), si está compilado.

Al cambiar de versión una dependencia o Siril: `tools/licencias.py` y revisar el diff.

## Qué salió de la revisión

- `siril/3rdparty_licenses/` tiene tres textos; el motor lleva bastante más. Además de las bibliotecas,
  el enlazador (`-Wl,--trace`) mete partes de Emscripten: musl, libc++, libc++abi, libunwind, compiler-rt,
  OpenMP de LLVM y dlmalloc. Esas se declararon a mano: el control no las mira.
- Dentro de `siril/src` hay código de otros proyectos: RawTherapee, match, KStars, imdeconv, NL-Bayes,
  DA3D, ESO-MIDAS, Little CMS (extensiones GPL), PIPP, TinyExpr, guided-filter, KOMBAT y Drizzle (AURA).
  Drizzle lo encontró el control, no el repaso a mano. El apilado planetario sigue a
  PlanetarySystemStacker: solo lo dicen los comentarios (sin copyright), así que el control no lo vería.
- Todas las licencias son compatibles con publicar el conjunto como GPL-3.0-or-later. Donde se puede
  elegir, vale la opción compatible: LibRaw y Cairo, LGPL-2.1; FreeType, GPL.
- Avisos que piden sus licencias: el del Independent JPEG Group y el de FreeType van al principio de su texto.
- La copia de Siril está modificada (parches de `native/patches/`) y la pantalla lo dice, como pide la GPL.

Es una revisión técnica hecha con cuidado, no un dictamen legal.

## Pendiente

**Metadatos para F-Droid**: describen cómo compilar un APK, con su identificador y sus versiones, y la
app Android (etapa D) está en pausa. Se hacen con I1.
