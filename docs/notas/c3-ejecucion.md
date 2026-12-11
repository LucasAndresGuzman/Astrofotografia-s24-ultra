# C3 · Revisión para la ejecución

Fecha: 2026-12-11

Objetivo: antes de llevar `siril-cli` al teléfono, revisar en el código de Siril lo que solo
puede fallar al ejecutar (no al compilar): rutas, datos, memoria, CPU, locales y temporales.
Resultado: **no hace falta ningún parche nuevo**. Todo se resuelve con variables de entorno,
recogidas en `native/runtime/siril-env.sh`, y se ha probado con `tools/test-entorno.sh`.

## Lo revisado

### Datos de Siril (`core/siril_app_dirs.c`)

- Compilamos con `-Drelocatable-bundle=yes` (`ENABLE_RELOCATABLE_RESOURCES 1`). El NDK define
  `__linux__` y `__ANDROID__`, así que se usa la rama **AppImage**:
  - datos en `$APPDIR/usr/share/siril` (catálogos de anotaciones, scripts, módulo Python);
  - traducciones en `$APPDIR/usr/share/locale`.
- Sin `APPDIR`, los datos quedan en NULL (no se usa `/usr/local/share/siril`, que en el
  teléfono no existiría) y Siril avisa: *"APPDIR environment variable not set in AppImage"*.
- El binario de Android contiene `APPDIR` y no contiene `/usr/local/share/siril/`
  (comprobado con `strings`).
- Estructura que tendrá el paquete de C4:
  ```
  siril/                      ← APPDIR
    usr/bin/siril-cli
    usr/share/siril/          ← catalogue/, scripts/, pixmaps/, python_module/ (1,4 MB)
    usr/share/doc/siril/      ← licencias (GPL: se incluyen)
    etc/fonts/fonts.conf      ← ver «Fuentes»
    siril-env.sh
  ```

### Configuración, carpeta inicial y repositorios

- Configuración: `g_get_user_config_dir()` → `$XDG_CONFIG_HOME/siril/config.1.5.ini`.
- Carpeta inicial: `g_get_user_special_dir()` (no hay `user-dirs.dirs`) → `g_get_home_dir()`.
  En `adb shell`, HOME suele ser `/`, que no se puede escribir: hay que fijar `HOME`.
- Repositorios de scripts y SPCC, y datos del usuario: `g_get_user_data_dir()` →
  `$XDG_DATA_HOME`.

### Temporales

- `com.pref.swap_dir = g_get_tmp_dir()`. Se usa para la carpeta de intercambio y el deshacer
  (`core/undo.c`); `filters/wavelets.c` también escribe allí.
- GLib usa `TMPDIR`; si no existe, cae en `/tmp`, que en Android **no existe**. Hay que fijar
  `TMPDIR`.
- Modo tubería (`-p`, `core/pipe.c`): las rutas por defecto están fijas en
  `/tmp/siril_command.{in,out}`. No hace falta parche porque `-r` y `-w` las cambian.
  `siril-env.sh` deja preparadas `SIRIL_PIPE_IN` y `SIRIL_PIPE_OUT` en `$TMPDIR`.
- `algos/astrometry_solver.c` usa `/tmp/asnet.sh`, pero solo en el camino de Windows/Cygwin.

### Memoria y CPU (`core/OS_utils.c`)

- Memoria disponible: primero los límites de cgroups (v1/v2), después `MemAvailable` de
  `/proc/meminfo`. Las dos fuentes son legibles en Android. Todos los fallos de lectura se
  tratan bien (devuelven «sin límite» o 0).
- **Riesgo**: `mem_ratio` vale por defecto 0,9 de la memoria disponible. Android mata
  procesos (lowmemorykiller) mucho antes de agotar `MemAvailable`. Para la prueba de C5 los
  scripts empezarán con `setmem 0.5`. En la etapa D, la app fijará el valor según
  `ActivityManager.getMemoryClass()` / `MemoryInfo`.
- CPU: `g_get_num_processors()` y `omp_get_num_procs()`, más la cuota de cgroups
  (`cpu.max`). Se usa el mínimo de las tres. En la nube, `cpu.max` = `max` da el mensaje
  *"Using cgroups limit on the number of processors: 2147483647"*; es inofensivo, porque el
  mínimo sigue siendo 4. En el S24 Ultra deberían salir 8 (1+3+2+2 núcleos).
- `siril_system_is_dark_mode()` (GSettings) solo lo llama la interfaz GTK y comprueba antes
  que exista el esquema: no aborta.

### Locales y gettext

- `setlocale(LC_ALL, "")`: bionic solo tiene `C` y `C.UTF-8`, así que la coma decimal nunca
  se convierte en punto por error (al contrario: es lo más seguro).
- gettext es `proxy-libintl` (stub): los mensajes salen en inglés. Las traducciones serían
  un trabajo de la etapa D, si se quieren.

### D-Bus y GApplication

- `siril-cli` crea un `GApplication` con `G_APPLICATION_NON_UNIQUE`. Sin bus de sesión y
  sin `$DISPLAY`, GLib no intenta lanzar `dbus-launch` (*"Cannot autolaunch D-Bus without X11
  $DISPLAY"*) y la aplicación sigue en modo local. No hace falta ninguna variable.

### Fuentes (fontconfig, para pango/cairo en `siril_plot`)

- Lo usan los gráficos que guardan PNG (`siril_plot.c`, p. ej. `cut` con PNG).
- El `fonts.conf` instalado en el prefijo busca en `/system/fonts` (bien), pero tiene como
  primera caché una ruta de la nube. fontconfig salta las cachés que no puede escribir y usa
  la siguiente (`$XDG_CACHE_HOME/fontconfig`), pero en el paquete C4 se copiará limpio y se
  apuntará con `FONTCONFIG_FILE`.

### Pila de los hilos

- En bionic, la pila de un hilo creado sin atributos (GThread) mide alrededor de 1 MB, frente
  a los 8 MB habituales en glibc. Se han buscado arrays locales grandes en el código común: el
  mayor tiene 2 KB. No se pueden descartar VLA grandes. Si en C5 aparece un SIGSEGV dentro de un
  hilo, será lo primero que se mire.

## Variables de entorno (`native/runtime/siril-env.sh`)

| Variable | Valor | Motivo |
|---|---|---|
| `APPDIR` | carpeta del paquete | datos en `usr/share/siril` |
| `HOME` | `datos/home` | carpeta inicial; HOME de adb (`/`) no es escribible |
| `XDG_CONFIG_HOME` | `datos/config` | `siril/config.1.5.ini` |
| `XDG_DATA_HOME` | `datos/share` | repositorios de scripts/SPCC |
| `XDG_CACHE_HOME` | `datos/cache` | caché de fontconfig |
| `XDG_STATE_HOME` | `datos/state` | por completitud |
| `TMPDIR` | `datos/tmp` | swap/undo, wavelets, tuberías |
| `FONTCONFIG_FILE` | `etc/fonts/fonts.conf` | si existe en el paquete |

El script funciona con `mksh` (el shell de Android) y con bash pasándole argumentos a `.`.
En shells que no los pasan (dash), se usa `SIRIL_PKG=... . ./siril-env.sh`.

## Comprobación: `tools/test-entorno.sh`

No hay emulador, así que se prueba la misma lógica con el build de Linux. Se ha recompilado
con `-Drelocatable-bundle=yes`, igual que Android (`tools/build-siril-linux.sh` lo fija
ahora). La prueba:

1. monta un paquete con la estructura de arriba;
2. carga `siril-env.sh` con **mksh** en un entorno vacío (`env -i`, como `adb shell`);
3. con `strace`, ejecuta un script: DNG sintético → FITS, TIFF, PNG y JPEG; después un FITS
   sintético con WCS en M42 y `catsearch M42`.

Resultado:

```
OK   generado resultado.fit / .tif / .png / .jpg
OK   OpenMP: using 4 logical
OK   configuración en XDG_CONFIG_HOME/siril
OK   lee catalogue/messier.csv de $APPDIR/usr/share/siril
OK   no busca datos en /usr/local/share/siril
OK   catsearch M42 resuelto con el catálogo local
OK   control: sin APPDIR el catálogo local no se encuentra (APPDIR es necesario)
OK   strace ve las escrituras de resultados (rutas relativas)
OK   todas las escrituras (9) quedan en el paquete o en trabajo/
OK   modo tubería en $TMPDIR: comandos y estado por las tuberías
test-entorno: todo OK
```

- El **control negativo** repite `catsearch` sin `APPDIR`. No encuentra el catálogo local y
  Linux intenta SIMBAD por red. Eso demuestra que la prueba distingue los dos casos.
- En Android, sin libcurl, ese mismo caso daría error en lugar de ir a la red.

## Para C4

- Empaquetar con la estructura de arriba. `fonts.conf` se copia sin la `<cachedir>` de la
  nube.
- `push-and-run.sh`: `adb push` a `/data/local/tmp/siril`, después
  `. ./siril-env.sh /data/local/tmp/siril` y `siril-cli -d trabajo -s prueba.ssf`.
- Scripts de prueba con `requires` y `setmem 0.5`. Incluir `catsearch` (lee los datos) y algo
  que pase por OpenMP, FFTW y OpenCV (registro y apilado de unas pocas imágenes).

## Propuesta: ejecutar en la nube con qemu-user

- `qemu-user-static` se puede instalar (Ubuntu). Con `/system/bin/linker64` y las bibliotecas
  de bionic de una imagen de sistema arm64 oficial (dl.google.com, vía `sdkmanager`),
  `siril-cli` de Android podría ejecutarse aquí antes de llegar al teléfono.
- Es opcional y no sustituye a C5 (no prueba el kernel del teléfono, ni SELinux, ni la
  memoria real), pero detectaría fallos de bionic/OpenMP antes. Sería un bloque aparte.
