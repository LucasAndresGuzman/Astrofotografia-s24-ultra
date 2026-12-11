#!/usr/bin/env bash
# test-entorno.sh — C3: comprueba native/runtime/siril-env.sh con el build de Linux.
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Monta un paquete con la misma estructura que tendrá el de Android (usr/bin, usr/share/siril,
# etc/fonts), carga el entorno, ejecuta un script de Siril (DNG -> FITS/TIFF/PNG/JPEG) y, con
# strace, verifica que:
#   1. los datos de Siril se leen de $APPDIR/usr/share/siril,
#   2. nada se escribe fuera del paquete y de la carpeta de trabajo (ni HOME real ni /tmp),
#   3. la configuración aparece en $XDG_CONFIG_HOME/siril.
# Uso: tools/test-entorno.sh   (requiere build/siril-linux con -Drelocatable-bundle=yes)
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
B=$ROOT/build/siril-linux
P=$ROOT/build/entorno-prueba
command -v strace >/dev/null || { echo "falta strace"; exit 1; }
grep -q '#define ENABLE_RELOCATABLE_RESOURCES 1' "$B/src/config.h" ||
  { echo "build/siril-linux no es relocatable: ejecuta tools/build-siril-linux.sh"; exit 1; }

# El shell de Android es mksh: si está instalado, el entorno se carga con él
SH=$(command -v mksh || command -v bash); echo "shell para siril-env.sh: $SH"
rm -rf "$P"; mkdir -p "$P/inst" "$P/paquete/usr/bin" "$P/paquete/usr/share" "$P/trabajo"
DESTDIR="$P/inst" meson install -C "$B" --no-rebuild >"$P/install.log"
cp "$B/src/siril-cli" "$P/paquete/usr/bin/"
cp -r "$P/inst/usr/local/share/siril" "$P/paquete/usr/share/"
python3 "$ROOT/tools/make-dng.py" "$P/trabajo/prueba.dng" >/dev/null
# FITS mínimo con WCS centrado en M42: catsearch busca primero en los catálogos locales
# ($APPDIR/usr/share/siril/catalogue), así que obliga a leer los datos del paquete.
python3 - "$P/trabajo/wcs.fit" <<'PY'
import sys, numpy as np
h = {"SIMPLE": True, "BITPIX": 16, "NAXIS": 2, "NAXIS1": 64, "NAXIS2": 64,
     "BZERO": 32768, "BSCALE": 1, "CTYPE1": "'RA---TAN'", "CTYPE2": "'DEC--TAN'",
     "CRVAL1": 83.8221, "CRVAL2": -5.3911, "CRPIX1": 32.5, "CRPIX2": 32.5,
     "CD1_1": -0.001, "CD1_2": 0.0, "CD2_1": 0.0, "CD2_2": 0.001, "EQUINOX": 2000.0}
def card(k, v):
    v = "T" if v is True else str(v)
    return f"{k:<8}= {v:>20}".ljust(80)
txt = "".join(card(k, v) for k, v in h.items()) + "END".ljust(80)
txt = txt.ljust(-(-len(txt) // 2880) * 2880)
datos = (np.full((64, 64), 1000, np.int32) - 32768).astype(">i2").tobytes()
datos = datos.ljust(-(-len(datos) // 2880) * 2880, b"\0")
open(sys.argv[1], "wb").write(txt.encode() + datos)
PY

cat >"$P/trabajo/prueba.ssf" <<'EOF'
requires 1.3.0
setmem 0.5
load prueba.dng
save resultado
savetif resultado
savepng resultado
savejpg resultado 90
load wcs.fit
catsearch M42
close
EOF

# Entorno limpio: solo lo que pone siril-env.sh (como en adb shell, sin XDG_* ni DISPLAY)
env -i PATH=/usr/bin:/bin "$SH" -c '
  . "$1/native/runtime/siril-env.sh" "$2/paquete"
  cd "$2/trabajo"
  strace -f -qq -e trace=openat,mkdir,mkdirat,unlink,unlinkat,rename,renameat,renameat2 \
    -o "$2/strace.txt" siril-cli -d "$2/trabajo" -s prueba.ssf
' _ "$ROOT" "$P" >"$P/siril.log" 2>&1 || { tail -20 "$P/siril.log"; echo "FALLO: siril-cli"; exit 1; }

fallos=0
ok() { echo "OK   $*"; }
ko() { echo "FALLO $*"; fallos=$((fallos+1)); }

for f in resultado.fit resultado.tif resultado.png resultado.jpg; do
  [ -s "$P/trabajo/$f" ] && ok "generado $f" || ko "no se generó $f"
done
grep -q "Parallel processing enabled" "$P/siril.log" && ok "OpenMP: $(grep -o 'using [0-9]* logical' "$P/siril.log" | head -1)" || ko "sin OpenMP"
ls "$P/paquete/datos/config/siril/"config*.ini >/dev/null 2>&1 && ok "configuración en XDG_CONFIG_HOME/siril" || ko "no hay configuración en datos/config/siril"

# Lecturas de datos de Siril
grep -q "openat(.*\"$P/paquete/usr/share/siril/catalogue/messier.csv\".* = [0-9]" "$P/strace.txt" &&
  ok "lee catalogue/messier.csv de \$APPDIR/usr/share/siril" || ko "no abre \$APPDIR/usr/share/siril/catalogue/messier.csv"
grep -q '/usr/local/share/siril' "$P/strace.txt" && ko "busca datos en /usr/local/share/siril" ||
  ok "no busca datos en /usr/local/share/siril"
grep -q "M42.*was found in the Messier catalogue" "$P/siril.log" &&
  ok "catsearch M42 resuelto con el catálogo local" || ko "catsearch no encontró M42 en el catálogo local"

# Control negativo: el mismo catsearch sin APPDIR no debe encontrar el catálogo local
printf 'requires 1.3.0\nload wcs.fit\ncatsearch M42\n' >"$P/trabajo/control.ssf"
env -i PATH=/usr/bin:/bin "$SH" -c '
  . "$1/native/runtime/siril-env.sh" "$2/paquete"; unset APPDIR; cd "$2/trabajo"
  siril-cli -d "$2/trabajo" -s control.ssf
' _ "$ROOT" "$P" >"$P/control.log" 2>&1 || true
grep -q "running command catsearch" "$P/control.log" || ko "control: catsearch no llegó a ejecutarse"
grep -q "was found in the Messier catalogue" "$P/control.log" &&
  ko "control: sin APPDIR también encuentra el catálogo (la prueba no discrimina)" ||
  ok "control: sin APPDIR el catálogo local no se encuentra (APPDIR es necesario)"

# Escrituras: openat con O_CREAT/O_WRONLY/O_RDWR, mkdir, unlink, rename fuera de lo permitido
grep -E 'O_CREAT|O_WRONLY|O_RDWR|mkdir|unlink|rename' "$P/strace.txt" | grep -v ' = -1 ' |
  grep -oE '"[^"]*"' | tr -d '"' | sed "s|^\([^/]\)|$P/trabajo/\1|" | sort -u >"$P/escrituras.txt"
fuera=$(grep -vE "^($P/|/dev/|/proc/)" "$P/escrituras.txt" || true)
grep -q "^$P/trabajo/resultado" "$P/escrituras.txt" && ok "strace ve las escrituras de resultados (rutas relativas)" ||
  ko "strace no registra las escrituras de resultados"
if [ -z "$fuera" ]; then
  ok "todas las escrituras ($(wc -l <"$P/escrituras.txt")) quedan en el paquete o en trabajo/"
else
  ko "escrituras fuera de lugar:"; echo "$fuera" | sed 's/^/       /'
fi
grep -q "^$P/paquete/datos/tmp" "$P/escrituras.txt" && ok "usa TMPDIR del paquete" || echo "INFO no escribió en TMPDIR (normal en este script)"

# Modo tubería (-p): tuberías en $TMPDIR pasadas con -r/-w (por defecto serían /tmp)
timeout 60 env -i PATH=/usr/bin:/bin "$SH" -c '
  . "$1/native/runtime/siril-env.sh" "$2/paquete"; cd "$2/trabajo"
  siril-cli -p -r "$SIRIL_PIPE_IN" -w "$SIRIL_PIPE_OUT" -d "$2/trabajo" >"$2/pipe-siril.log" 2>&1 &
  pid=$!; i=0
  while [ ! -p "$SIRIL_PIPE_IN" ] || [ ! -p "$SIRIL_PIPE_OUT" ]; do
    sleep 0.2; i=$((i+1)); [ $i -gt 50 ] && exit 1
  done
  cat "$SIRIL_PIPE_OUT" >"$2/pipe-salida.txt" & lector=$!
  printf "requires 1.3.0\nload prueba.dng\nsavetif por_tuberia\nexit\n" >"$SIRIL_PIPE_IN"
  wait $pid; rc=$?; sleep 0.5; kill $lector 2>/dev/null; exit $rc
' _ "$ROOT" "$P" || ko "modo tubería: siril-cli no terminó bien"
[ -p "$P/paquete/datos/tmp/siril_command.in" ] && grep -q "status: success savetif" "$P/pipe-salida.txt" &&
  [ -s "$P/trabajo/por_tuberia.tif" ] && ok "modo tubería en \$TMPDIR: comandos y estado por las tuberías" ||
  ko "modo tubería no funcionó (ver pipe-salida.txt)"

echo
[ $fallos -eq 0 ] && echo "test-entorno: todo OK" || { echo "test-entorno: $fallos fallo(s)"; exit 1; }
