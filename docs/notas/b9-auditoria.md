# B9 · Auditoría del prefijo

`tools/auditar-prefijo.py` revisa todo `native/deps/prefix/arm64-v8a` y escribe un informe
Markdown (por defecto en `build/auditoria/informe.md`; la copia de este bloque está en
[b9-informe-auditoria.md](b9-informe-auditoria.md)).

## Qué comprueba
1. **Arquitectura**: cada objeto de cada `.a` (incluidas las de `lib/opencv4/3rdparty`) debe
   ser AArch64.
2. **Tamaño** y número de objetos por biblioteca.
3. **Símbolos sin resolver**: cada paquete pkg-config se enlaza *completo*
   (`--whole-archive`, no solo lo que use un programa de prueba) en una `.so` de Android con
   `--no-undefined`, junto con sus dependencias (`pkg-config --static`) y lo que Android
   garantiza (libc, libm, libdl, liblog, libz) más libc++ y OpenMP estáticos.
   Así también se detecta código compilado sin `-fPIC` (una `.so` no enlazaría).
   fftw3f_omp y fftw3f_threads, que no tienen `.pc`, se auditan aparte.

## Resultado
- 32 bibliotecas (226 MB con símbolos), todas AArch64.
- 27 paquetes: **todos resueltos, sin símbolos pendientes** (también los 5 que Siril no usa).
- Contraprueba: enlazar LibRaw sin sus dependencias da 17 símbolos sin resolver (lcms2,
  libjpeg), así que el método detecta los fallos de verdad.
- Tamaños: el prefijo ocupa ~300 MB con símbolos de depuración; OpenCV completo enlazado
  ocupa 87 MB con símbolos. En `libsiril.so` solo entrará lo que Siril use y se quitarán los
  símbolos al empaquetar (el programa de prueba de OpenCV pasa de 39 MB a 5,2 MB).

## Problema del propio script, corregido
La primera ejecución dio "símbolos duplicados" en GLib: `glib-2.0.pc` lista `-lintl` dos veces
y el script cargaba esa biblioteca completa dos veces. Ahora se eliminan repeticiones.

## Etapa B completa
14 recetas + wcslib de Siril. Lo que queda abierto para la etapa C:
cairo, pango y gdk-pixbuf (Siril las exige aunque no use GTK; ver A3) y los subproyectos
kplot, htmesh, healpix_cxx y librtprocess.
