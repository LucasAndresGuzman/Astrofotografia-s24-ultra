# C4b · Prueba con qemu-user y el sistema real de Android 15

Fecha: 2026-12-12. Resultado: el paquete pasa **29/29** con el cargador, bionic, mksh, toybox y
awk reales de Android 15, después de corregir **tres fallos que habrían aparecido en el Galaxy
o en la app** y que la autoprueba de Linux no veía.

## Montaje (`tools/test-qemu.sh`)

1. Imagen oficial del emulador **Android 15 (API 35), arm64-v8a** (`arm64-v8a-35_r02.zip`,
   733 MB, dl.google.com), comprobada con el SHA-1 del índice `sys-img2-3.xml`. One UI 7 del
   S24 Ultra es Android 15.
2. `system.img` es un disco GPT con `vbmeta` y `super` (particiones dinámicas). Lo lee el nuevo
   `tools/lpunpack.py` (formato LP de AOSP) y saca la partición `system` (ext4), que se extrae
   con `debugfs` (no hace falta montar nada). El cargador y bionic salen del APEX
   `com.android.runtime` (otro ext4 dentro de un zip). Los enlaces absolutos (`/apex/...`) se
   pasan a relativos para que qemu los resuelva dentro de la raíz.
3. `binfmt_misc` + `qemu-aarch64-static` con `QEMU_LD_PREFIX`: los ejecutables ARM64 se lanzan
   solos, también los que arranca el mksh de Android (siril-cli, generar-tomas, toybox, awk).
4. `/linkerconfig/ld.config.txt` mínimo (en el teléfono lo genera linkerconfig al arrancar),
   como la sección `unrestricted` de `/data/local/tmp`.
5. `probar.sh` se ejecuta con `env -i`, el `sh` de Android y `PATH` = `/system/bin` de la imagen,
   en una ruta larga a propósito (> 79 caracteres hasta los temporales).

La primera vez descarga y extrae (~2 min, 1,4 GB en `build/qemu`); después, ~1 min por prueba.

## Fallos encontrados y corregidos

### 1. Ondículas con rutas temporales largas (fallo de Siril) → parche 0006

`wavelet`/`wrecons` fallaban con `wave_io_write: error opening file`. `io_wave.c` copia la ruta
del `.wave` en `string` (`char[80]`, `STRING_SIZE`) y la corta a 79 caracteres:

- en qemu la ruta tenía 97 caracteres: el corte caía en mitad de una carpeta → no se abre;
- en Linux tenía 88 y funcionaba **por casualidad**: el corte caía dentro del nombre del archivo,
  así que escribía y leía `r_rawdat` en la carpeta correcta;
- en `/data/local/tmp` (46) no fallaría, pero en la app TMPDIR será
  `/data/user/0/<paquete>/cache/...`, muy cerca del límite.

`native/patches/0006-wave-ruta-larga.patch`: el nombre se construye con `g_strconcat` sin
límite. Es un fallo de Siril también en escritorio; candidato a enviarse a upstream.
Además, Siril sigue el script aunque falle un comando (el script terminaba "successfully"), así
que `probar.sh` ahora comprueba el mensaje de éxito de cada comando de la prueba 3.

### 2. Fuentes fuera del paquete → `XDG_DATA_DIRS` en siril-env.sh

Con `<dir prefix="xdg">fonts</dir>`, fontconfig 2.15 recorre también `XDG_DATA_DIRS`, que por
defecto es `/usr/local/share:/usr/share`. En qemu acababa usando las fuentes de la máquina
(FreeSerif, Inter) y el gráfico salía "bien" sin haber probado las de Android. En el teléfono
esas carpetas no existen, pero el entorno debe ser hermético: siril-env.sh fija
`XDG_DATA_DIRS=$SIRIL_PKG/usr/share` (lo usa también glib). El `fonts.conf` del paquete ya solo
lista `/system/fonts`; la autoprueba de Linux añade `/usr/share/fonts` a su copia.

### 3. Gráfico sin texto ni curvas → comprobación nueva en probar.sh

Solo con fuentes de Android, `perfil.png` salía con cuadraditos en lugar de letras y **sin ejes
ni curvas**, aunque Siril decía `perfil.png has been saved`. Pango avisaba `failed to create
cairo scaled font`: cuando cairo falla al crear la fuente, el contexto queda en error y no
dibuja nada más.

Diagnóstico con pruebas mínimas en C compiladas para Android:
- FreeType + cairo directo con `/system/fonts/NotoSerif-Regular.ttf`: OK (texto correcto);
- fontconfig → `cairo_ft_font_face_create_for_pattern`: `file not found`;
- qemu `-strace`: `faccessat("/system/fonts/NotoSerif-Regular.ttf") = -1 ENOENT`. qemu 8.2
  traduce `openat`/`stat` a la raíz de Android, pero no `faccessat`, y cairo comprueba con
  `access()` que el archivo existe antes de abrirlo.

Conclusión: **artefacto de qemu, no del teléfono** (allí `/system/fonts` existe de verdad).
`test-qemu.sh` crea en la máquina un enlace `/system/fonts` → fuentes de la imagen, y el
gráfico sale con Roboto de Android 15 (fuente variable) sin avisos. Lo que sí queda es la
comprobación nueva: `probar.sh` falla si el registro tiene avisos de pango/cairo/fontconfig.
Control negativo: sin el enlace, `probar.sh` da 1 fallo ("avisos de fuentes"); con él, 29/29.

### Otros arreglos

- **Versión**: `siril-cli --version` decía `1.5.0-309b9e3` (commit de este repositorio, porque
  `build/siril-src` no es un repositorio y el `git show` de meson.build subía al nuestro).
  `build-siril-android.sh` pasa `GIT_DIR` del submódulo: ahora `1.5.0-f33c0b2`, como Linux.
- `test-qemu.sh`: `[[ ]] && ...` como última orden del bucle hacía fallar el script con
  `set -e`; cambiado por `if`.

## Resultados

| | Linux (autoprueba) | qemu + Android 15 |
|---|---|---|
| probar.sh | 29/29 | 29/29 |
| Tomas generadas | — | 19 de 20 idénticas bit a bit; en la otra difiere 1 píxel de 2.880.000 en 9·10⁻¹⁰ (redondeo de `exp`/`cos` de bionic) |
| Ruido de fondo del apilado | ×6,77 | ×6,77 |
| Métricas completas | 6,38 · 20 · 0,0111° · 0,206 px · 0,0595 | idénticas |
| Diferencia entre apilados | — | máx. 0,032, RMS 0,0004 |
| Duración (4 núcleos) | ~10 s | ~60 s (CPU emulada) |

## Lo que qemu no cubre (queda para C5)

Núcleo de Samsung (aquí el de la máquina), SELinux (`adb shell` puede ejecutar en
`/data/local/tmp`), servicio de propiedades (`getprop` sale vacío), límites reales de memoria y
el lowmemorykiller, los 8 núcleos heterogéneos del Snapdragon 8 Gen 3, temperatura y
rendimiento real. Notas menores: fontconfig intenta leer `conf.avail` en la ruta del prefijo
de compilación (`FC_TEMPLATEDIR`, solo descripciones; en el teléfono no existe y no afecta);
Siril intenta preparar Python en cada arranque (ya anotado en C4).
