# C4 · Paquete de prueba

Fecha: 2026-12-12. Resultado: `build/paquete/siril-android-arm64.tar.gz` (13 MB, 143 entradas),
verificado con readelf y con una autoprueba completa usando los binarios de Linux.

## Cómo se genera

```
tools/build-siril-android.sh      # si no está build/siril-android
tools/build-siril-linux.sh        # para la autoprueba (relocatable)
tools/build-paquete.sh            # monta, verifica, autoprueba y empaqueta (~15 s)
```

## Estructura

```
siril/
  LEEME.txt              instrucciones (adb o Termux)
  siril-env.sh           entorno de C3 (APPDIR, HOME, XDG_*, TMPDIR, FONTCONFIG_FILE)
  probar.sh              pruebas en el teléfono → datos/informe/resumen.txt
  etc/fonts/fonts.conf   nuevo, limpio: /system/fonts, caché en $XDG_CACHE_HOME
  usr/bin/siril-cli      28 MB sin símbolos (92 MB con ellos en build/)
  usr/bin/generar-tomas  16 KB, crea las 20 tomas sintéticas en el teléfono
  usr/share/siril        datos de Siril (catálogos, scripts), 1,4 MB
  usr/share/doc          licencias de Siril, de las 22 dependencias, subproyectos y NDK;
                         licencias/FUENTES.txt indica commit y versiones del código fuente
  pruebas/               entorno.ssf, apilado.ssf, funciones.ssf, prueba.dng, wcs.fit,
                         escena.txt (escena de las tomas), movimientos.txt (movimientos reales)
```

## Decisión: las tomas se generan en el teléfono

Las 20 tomas de la referencia (A4) ocupan 230 MB en float32; en 16 bits y comprimidas siguen
siendo ~106 MB, porque el ruido no se comprime. En su lugar:

- `tools/testdata.py escena` escribe la escena (450 estrellas, 40 píxeles calientes y el
  desplazamiento/giro de cada toma) en un texto de 30 KB, más `meta.json` para las métricas.
- `native/runtime/generar-tomas.c` hace el render y el ruido igual que `testdata.py`, con un
  generador entero (splitmix64 + Box-Muller) que da lo mismo en x86_64 y ARM64. Tarda ~2 s.

Con estas tomas el pipeline de referencia cumple los límites de `data/reference/limits.json`:
mejora ×6,38 · 20 tomas alineadas · giro 0,0111° · desplazamiento 0,206 px · píxeles calientes
0,0595 (con las tomas de Python: 6,35 / 0,0057° / 0,19 px / 0,0581).

## probar.sh (lo que se ejecuta en el teléfono)

Funciona con mksh (adb shell) y bash (Termux); solo usa órdenes de toybox. Cuatro pruebas,
21 comprobaciones:

1. **entorno**: DNG → FITS/TIFF/PNG/JPEG, `catsearch M42` con el catálogo del paquete,
   configuración en `datos/config/siril`, OpenMP activo.
2. **apilado**: genera las tomas, `convert` + `register` + `stack` (pipeline de A4 con
   `setmem 0.5`). Comprueba en el propio teléfono, con awk:
   - reducción del ruido de fondo (`bgnoise` de la toma 1 frente al apilado) ≥ 5
     (en Linux: ×6,77);
   - alineación: las matrices H del `.seq` frente a `movimientos.txt` (la misma cuenta que
     `regcheck` de testdata.py), giro ≤ 0,05° y desplazamiento ≤ 0,5 px.
   Si el teléfono no tuviera awk (Android lo trae desde la versión 9), avisa y guarda los
   registros sin comparar.
3. **funciones** sobre el apilado: `fftd` (FFTW), `wavelet`/`wrecons` (ondículas, usan
   TMPDIR), `rotate`/`resample` (OpenCV), `subsky` (GSL), `profile` → PNG con cairo, pango y
   fontconfig.
4. **tubería**: `siril-cli -p -r/-w` con las tuberías en `$TMPDIR`, como lo usará la app.

siril-cli se lanza con `PATH` reducido a `usr/bin` del paquete: Siril intenta preparar un
entorno de Python al arrancar (`initialize_python_venv_in_thread`, en todas las ejecuciones).
Sin python3 solo deja un error en el registro; con el python3 de Termux intentaría crear un
venv e instalar paquetes por la red.

Al terminar borra las tomas y la secuencia (~700 MB) salvo con `--conservar`, y deja en
`datos/informe/` resumen.txt, los registros de Siril, `light_.seq` y `perfil.png`.

## Verificación (Hecho cuando: .tar listo y verificado con readelf)

readelf sobre los dos ejecutables:

| | siril-cli | generar-tomas |
|---|---|---|
| Máquina / tipo | AArch64, PIE | AArch64, PIE |
| Intérprete | /system/bin/linker64 | /system/bin/linker64 |
| NEEDED | libm, libdl, liblog, libc | libm, libdl, libc |
| Segmentos LOAD | 16 KB | 16 KB |
| API mínima (nota android.ident) | 29 | 29 |
| TEXTREL | no | no |

No hay ninguna `.so` en el paquete.

Autoprueba: el mismo paquete con siril-cli y generar-tomas de Linux, `env -i` + mksh:
**21/21 OK** y las 5 métricas completas dentro de los límites. generar-tomas es determinista
(misma toma en dos ejecuciones). `tools/test-entorno.sh` (C3) sigue todo OK; su FITS con WCS
pasa a `tools/make-wcs.py`, compartido con el paquete.

## Para C5 (en el Galaxy)

- `tools/push-and-run.sh` (en el ordenador): comprueba adb y que el teléfono es arm64-v8a,
  copia el paquete a `/data/local/tmp/siril`, ejecuta `probar.sh` y trae `informe-galaxy/`.
- Sin ordenador: Termux, `tar xzf` en `~` y `sh probar.sh`.
- Riesgos que solo se verán allí: linker64 y bionic reales, OpenMP estático, memoria
  (`setmem 0.5`), fuentes de /system/fonts, awk de Android. Antes de C5, C4b los prueba en la
  nube con qemu-user y las bibliotecas de una imagen de sistema oficial (ver c4b-qemu.md:
  3 fallos corregidos y 29 comprobaciones en vez de 21).
