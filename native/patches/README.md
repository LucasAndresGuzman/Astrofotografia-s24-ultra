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
| 0007-includes-estandar | `<algorithm>` y `<new>` que faltaban (image.hpp, librtprocess); la libc++ de Emscripten no los trae de rebote. Candidato a upstream | W7 |
| 0008-emscripten | meson.build (Emscripten como Linux sin `-rdynamic`/`-lrt`), `fseeko` en ser.h, memoria del montón de wasm en OS_utils.c y sin venv de Python al arrancar | W7 |
| 0009-firmas-wasm | Firmas exactas en dos llamadas por puntero (`activate` de main-cli.c, `g_strdup` como `GCopyFunc` en preprocess.c); en wasm abortaban. Candidato a upstream | W7 |
| 0010-asinh-sincrono | `process_asinh()` lanzaba el trabajo en otro hilo y leía `args->retval` enseguida (memoria que el trabajo libera): en Linux `asinh` fallaba tras «Asinh stretch succeeded» y paraba los scripts. Ahora llama al trabajo directamente, como `autostretch`. Candidato a upstream | E10 |
| 0011-ght-historial | `process_ghs()` leía los parámetros para el historial después de que el trabajo los liberara: siril-cli de Linux abortaba con «buffer overflow detected» tras `ght`. Ahora se copian antes. Candidato a upstream | E10 |
| 0012-curves-y-satu | Comando nuevo `curves [-algo=] [-channel=rgbk\|r\|g\|b\|l\|c\|s] x,y … [-mask]`: las curvas de la herramienta gráfica (`apply_curve()` de `curve_transform.c`) desde un script, porque sin GTK no había forma de usarlas. Y `process_satu()` tenía el mismo fallo que `asinh` (0010): ahora llama al trabajo directamente. Candidato a upstream | E11 |
| 0013-memoria-y-disco-web | Solo Emscripten. **Memoria:** límite del motor en MB (`siril_web_limite_mb`, lo pone la página según la RAM del dispositivo); `get_available_memory()` del 0008 pasa a devolver lo que el montón de wasm aún puede crecer hasta ese límite más el hueco libre del final (los huecos de dentro, troceados, no cuentan), así que bloques del apilado, hilos y filtros se adaptan solos. **Disco:** `find_space()` devuelve `siril_web_disco_libre_mb` (de `navigator.storage.estimate()`) en lugar del statvfs inventado de Emscripten (~1,9 GiB, que hacía abortar la alineación de 60 tomas de 12 MP) | E14 |
| 0014-catalogo-local-sin-nomad | `local_kstars_available()` exigía los cuatro catálogos de KStars, NOMAD (1,4 GB) incluido; sin él, Siril no usaba los otros tres y los buscaba por internet. Ahora bastan namedstars, unnamedstars y Tycho-2 (78 MB), y NOMAD se salta si no está, como ya se hacía con magnitudes límite por debajo de 12. Con los cuatro archivos, todo igual. Candidato a upstream | G1 |
| 0015-platesolve-campos-anchos | `platesolve` con los campos de un móvil (30–160″/px, hasta 90°): la búsqueda cercana traía del catálogo solo las estrellas dentro del radio de búsqueda (no ese radio más medio campo) y separaba los centros medio campo cuando la resolución solo tolera ~0,6° de error; la comprobación de la transformación tenía un margen absoluto (0,06 % a 161″/px), y el emparejado fino usaba un radio de 5″ (0,03 px a 161″/px), así que no salían nunca los polinomios de distorsión. Ahora un recorte de 25° se resuelve con el centro desviado hasta 9° y la foto entera con distorsión de hasta un 1–2 %, con SIP. Candidato a upstream | G2 |
