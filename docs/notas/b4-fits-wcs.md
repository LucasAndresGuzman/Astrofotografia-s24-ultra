# B4 · cfitsio y wcslib

## cfitsio 4.6.3 (receta `cfitsio`, CMake, 10 s)
- Sin curl (Siril no abre FITS por red), sin bzip2, sin utilidades ni pruebas.
- **Con pthreads**: Siril consulta `fits_is_reentrant()` (registration/mpp.cpp) para decidir
  si lee secuencias en paralelo; sin hilos perdería velocidad en el S24.
- zlib: la de Android (`libz.so` del NDK, API estable).
- Prueba: crea un FITS 4×4 en memoria (`mem://`), lo escribe y comprueba `fits_is_reentrant()`.
- HEASARC no publica sumas: SHA-256 fijada en la primera descarga.
- Versión: 4.6.3 en vez de la recién salida 4.7.0, por prudencia.

## wcslib 8.2.0 (la copia de Siril, `siril/subprojects/wcslib`)
Siril declara `dependency('wcslib', fallback: ['wcslib', 'wcslib_dep'])`: si no hay wcslib en
el prefijo, compila su propia copia. Se usa esa (misma versión que Siril prueba, sin receta
extra, y los analizadores lex ya vienen generados, así que no hace falta flex).

`tools/test-subproyectos.sh` compila cada subproyecto de Siril por separado con los cross-files
de Android y enlaza un programa de prueba:
- wcslib: proyección TAN centrada en M42, `wcsp2s` del píxel de referencia devuelve
  AR = 83,82° (enlaza; ejecutarlo requiere el teléfono).
- El script está preparado para añadir kplot, htmesh, healpix_cxx, librtprocess y yyjson en
  los bloques siguientes.
