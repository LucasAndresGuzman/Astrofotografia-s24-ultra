Parches sobre Siril, numerados y aplicados en orden (etapa C).

Base: Siril `7c761ce` (25-12-2026). Se pasan a otra versión con `tools/actualizar-siril.sh`, que también
escribe los archivos: ver [docs/actualizar-siril.md](../../docs/actualizar-siril.md). Los números no se reutilizan.

Cuáles siguen haciendo falta en el Siril de hoy, y cuáles se ofrecen a su equipo:
[docs/notas/i5-contacto.md](../../docs/notas/i5-contacto.md).

| Parche | Motivo | Bloque |
|---|---|---|
| 0001-gdk-pixbuf-opcional | gdk-pixbuf solo es obligatoria con GTK, JPEG XL o XISF | C1/C2 |
| 0002-backtrace-android | `backtrace()` existe en el NDK solo desde la API 33 (la app apunta a la 29) | C2 |
| 0003-shm-android | Android no tiene `shm_open`/`shm_unlink` | C2 |
| 0004-meson-android | Android se trata como Linux en meson.build | C2 |
| 0006-wave-ruta-larga | `io_wave.c` cortaba a 79 caracteres la ruta del `.wave` temporal: con un TMPDIR largo fallaban `wavelet`/`wrecons`. Fallo de Siril también en escritorio; candidato a enviarse a upstream | C4b |
| 0007-includes-estandar | `<algorithm>` y `<new>` que faltaban (image.hpp, librtprocess); la libc++ de Emscripten no los trae de rebote. Candidato a upstream | W7 |
| 0008-emscripten | meson.build (Emscripten como Linux sin `-rdynamic`/`-lrt`), `fseeko` en ser.h, memoria del montón de wasm en OS_utils.c y sin venv de Python al arrancar | W7 |
| 0009-firmas-wasm | Firmas exactas en dos llamadas por puntero (`activate` de main-cli.c, `g_strdup` como `GCopyFunc` en preprocess.c); en wasm abortaban. Candidato a upstream | W7 |
| 0012-curves-y-satu | Comando nuevo `curves [-algo=] [-channel=rgbk\|r\|g\|b\|l\|c\|s] x,y … [-mask]`: las curvas de la herramienta gráfica (`apply_curve()` de `curve_transform.c`) desde un script, porque sin GTK no había forma de usarlas. Candidato a upstream | E11 |
| 0013-memoria-y-disco-web | Solo Emscripten. **Memoria:** límite del motor en MB (`siril_web_limite_mb`, lo pone la página según la RAM del dispositivo); `get_available_memory()` del 0008 pasa a devolver lo que el montón de wasm aún puede crecer hasta ese límite más el hueco libre del final (los huecos de dentro, troceados, no cuentan), así que bloques del apilado, hilos y filtros se adaptan solos. **Disco:** `find_space()` devuelve `siril_web_disco_libre_mb` (de `navigator.storage.estimate()`) en lugar del statvfs inventado de Emscripten (~1,9 GiB, que hacía abortar la alineación de 60 tomas de 12 MP) | E14 |
| 0014-catalogo-local-sin-nomad | `local_kstars_available()` exigía los cuatro catálogos de KStars, NOMAD (1,4 GB) incluido; sin él, Siril no usaba los otros tres y los buscaba por internet. Ahora bastan namedstars, unnamedstars y Tycho-2 (78 MB), y NOMAD se salta si no está, como ya se hacía con magnitudes límite por debajo de 12. Con los cuatro archivos, todo igual. Candidato a upstream | G1 |
| 0015-platesolve-campos-anchos | `platesolve` con los campos de un móvil (30–160″/px, hasta 90°): la búsqueda cercana traía del catálogo solo las estrellas dentro del radio de búsqueda (no ese radio más medio campo) y separaba los centros medio campo cuando la resolución solo tolera ~0,6° de error; la comprobación de la transformación tenía un margen absoluto (0,06 % a 161″/px), y el emparejado fino usaba un radio de 5″ (0,03 px a 161″/px), así que no salían nunca los polinomios de distorsión. Ahora un recorte de 25° se resuelve con el centro desviado hasta 9° y la foto entera con distorsión de hasta un 1–2 %, con SIP. Candidato a upstream | G2 |
| 0016-historial-en-scripts | La pila de deshacer de Siril estaba apagada en scripts (`com.script`) y no había comandos. Nuevos `history on\|off` (apagada por defecto: cada paso es una copia de la imagen; cargar otra la vacía), `history` (lista los pasos), `undo [n]` y `redo [n]` (con `undo_display_data()`, la función del botón de la interfaz: la imagen exacta). El trabajador genérico mira `undo_wanted()`. Y un fallo de la interfaz también: el resumen del paso iba a `undo_save_state()` como formato de printf, y «50%,» dejaba vacía la descripción con el vsnprintf de Emscripten. Candidato a upstream | G6 |
| 0017-subsky-puntos | `subsky` solo podía colocar las muestras del fondo en cuadrícula; las puestas a mano eran cosa de la interfaz gráfica o de Python. Nueva opción `-points=x,y;x,y;…` (fracciones de 0 a 1 desde arriba a la izquierda), con `-rbf` o con el grado del polinomio; falla si no hay puntos suficientes. `seqsubsky` no cambia. Candidato a upstream | H3 |
| 0020-fftw-hilos-openmp | Con la FFTW de hilos POSIX, Siril solo declaraba la función que reparte sus bucles con OpenMP; no la llamaba. FFTW y OpenMP usaban cada uno su grupo de hilos: el doble de hilos que núcleos. Dentro de una región paralela, la FFT va en su hilo (si no, DA3D bloqueaba el motor web). Candidato a upstream | H5 |
| 0021-bucles-largos-wasm | V8 no pasa al código optimizado una función que ya está corriendo. El apilado y DA3D eran un solo bucle largo y corrían enteros con el código lento; ahora cada línea y cada parche es una llamada. Apilar, 3 veces más rápido; DA3D, 4 | H5 |
| 0022-secuencias-un-nivel-wasm | Desde `7c761ce`, cada imagen de una secuencia puede abrir más hilos dentro del suyo. En el navegador son «workers» nuevos: con 4 hilos llegaba a haber 28 y alinear tardaba el doble. En la web, un solo nivel, como antes; en Linux no molesta | I4 |

Quitados al pasar de `f33c0b2` a `7c761ce` (I4), porque Siril ya lo hace: 0005 (SPCC sin libcurl), 0010
(`asinh`), 0011 (`ght`), 0018 (memoria de las máscaras) y 0019 (`boxselect -clear`).
