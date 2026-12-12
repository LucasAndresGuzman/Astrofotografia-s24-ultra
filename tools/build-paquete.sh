#!/usr/bin/env bash
# build-paquete.sh — C4: paquete de prueba de siril-cli para Android (arm64-v8a).
# SPDX-License-Identifier: GPL-3.0-or-later
#
#  1. monta build/paquete/siril con el binario de build/siril-android (sin símbolos), los datos
#     de Siril, licencias, fonts.conf, siril-env.sh, probar.sh y los datos de prueba;
#  2. compila native/runtime/generar-tomas.c para Android (las 20 tomas se crean en el teléfono);
#  3. verifica los ejecutables con readelf (AArch64, linker64, PIE, solo bibliotecas del
#     sistema, segmentos alineados a 16 KB, sin TEXTREL);
#  4. autoprueba: el mismo paquete con los binarios de Linux pasa probar.sh en un entorno vacío
#     (con mksh si está) y las métricas completas de tools/testdata.py;
#  5. empaqueta build/paquete/siril-android-arm64.tar.gz (+ .sha256).
# Uso: tools/build-paquete.sh [--sin-autoprueba]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
source "$ROOT/tools/android-env.sh"
BA=$ROOT/build/siril-android
BL=$ROOT/build/siril-linux
P=$ROOT/build/paquete
S=$P/siril
TAR=$P/siril-android-arm64.tar.gz
CC_A=$ANDROID_TOOLCHAIN/bin/aarch64-linux-android$ANDROID_API-clang
READELF=$ANDROID_TOOLCHAIN/bin/llvm-readelf
STRIP=$ANDROID_TOOLCHAIN/bin/llvm-strip
AUTOPRUEBA=1
[[ ${1:-} == --sin-autoprueba ]] && AUTOPRUEBA=0
[[ -x $BA/src/siril-cli ]] || { echo "falta $BA/src/siril-cli: ejecuta tools/build-siril-android.sh" >&2; exit 1; }

echo "== Estructura en $S"
rm -rf "$P"; mkdir -p "$S/usr/bin" "$S/usr/share/doc" "$S/etc/fonts" "$S/pruebas" "$P/inst"
DESTDIR="$P/inst" meson install -C "$BA" --no-rebuild >"$P/install.log"
cp -r "$P/inst/usr/local/share/siril" "$S/usr/share/"
cp -r "$P/inst/usr/local/share/doc/siril" "$S/usr/share/doc/"
"$STRIP" --strip-all -o "$S/usr/bin/siril-cli" "$BA/src/siril-cli"
"$CC_A" -O2 -Wall -Wextra -Werror -fPIE -pie -Wl,-z,max-page-size=16384 \
  -o "$S/usr/bin/generar-tomas" "$ROOT/native/runtime/generar-tomas.c" -lm
"$STRIP" --strip-all "$S/usr/bin/generar-tomas"
install -m 644 "$ROOT/native/runtime/fonts.conf" "$S/etc/fonts/fonts.conf"
install -m 644 "$ROOT/native/runtime/siril-env.sh" "$S/siril-env.sh"
install -m 755 "$ROOT/native/runtime/probar.sh" "$S/probar.sh"
install -m 644 "$ROOT/native/runtime/LEEME.txt" "$S/LEEME.txt"

echo "== Datos de prueba"
cp "$ROOT"/native/runtime/pruebas/*.ssf "$S/pruebas/"
python3 -I "$ROOT/tools/make-dng.py" "$S/pruebas/prueba.dng" >/dev/null
python3 -I "$ROOT/tools/make-wcs.py" "$S/pruebas/wcs.fit"
python3 -I "$ROOT/tools/testdata.py" escena "$S/pruebas/escena.txt" "$P/meta.json" --n 20 --seed 42 >/dev/null
python3 -I - "$P/meta.json" "$S/pruebas/movimientos.txt" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
with open(sys.argv[2], "w") as f:
    f.write("# dx dy giro_grados de cada toma (de tools/testdata.py escena, semilla %d)\n" % m["seed"])
    for fr in m["frames"]:
        f.write(f"{fr['dx']} {fr['dy']} {fr['rot_deg']}\n")
PY

echo "== Licencias y fuentes"
L=$S/usr/share/doc/licencias
mkdir -p "$L"
for d in "$ROOT"/native/deps/src/*/; do
  n=$(basename "$d")
  [[ $n == fontconfig-2.16.0 ]] && continue      # descarga antigua; la receta usa 2.15.0
  mkdir -p "$L/$n"
  find "$d" -maxdepth 1 -type f \( -iname 'copying*' -o -iname 'licen[cs]e*' -o -iname 'copyright*' \) \
    -exec cp {} "$L/$n/" \;
  [[ -d $d/licenses ]] && cp -r "$d/licenses/." "$L/$n/"
  [[ -d $d/LICENSES ]] && cp -r "$d/LICENSES" "$L/$n/"
done
for d in "$ROOT"/build/siril-src/subprojects/*/; do
  n=siril-subproyecto-$(basename "$d")
  f=$(find "$d" -maxdepth 1 -type f \( -iname 'copying*' -o -iname 'licen[cs]e*' -o -iname '*licenses*' \))
  [[ -n $f ]] && { mkdir -p "$L/$n"; cp $f "$L/$n/"; }
done
mkdir -p "$L/ndk-libcxx-openmp"
cp "$ANDROID_TOOLCHAIN/NOTICE" "$L/ndk-libcxx-openmp/NOTICE"
SIRIL_COMMIT=$(git -C "$ROOT/siril" rev-parse HEAD 2>/dev/null || echo desconocido)
REPO_COMMIT=$(git -C "$ROOT" rev-parse HEAD)
{
  echo "Siril para Android (paquete de prueba) — código fuente"
  echo
  echo "siril-cli y generar-tomas se publican bajo GPL-3.0-or-later. El código fuente completo"
  echo "correspondiente a este paquete es:"
  echo "  repositorio: https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra"
  echo "  commit del repositorio: $REPO_COMMIT"
  echo "  Siril (submódulo siril/): commit $SIRIL_COMMIT + parches de native/patches/"
  echo "  dependencias: recetas de native/deps/recipes/ (versión y URL de cada fuente):"
  for r in "$ROOT"/native/deps/recipes/*.sh; do
    v=$(grep -m1 -E '^VERSION=' "$r" | cut -d= -f2 | tr -d '"')
    echo "    $(basename "$r" .sh) ${v:-git}"
  done
  echo
  echo "Las licencias de cada componente están en esta carpeta."
} >"$L/FUENTES.txt"

echo "== Verificación con readelf"
fallos=0
for b in "$S/usr/bin/siril-cli" "$S/usr/bin/generar-tomas"; do
  n=$(basename "$b")
  h=$("$READELF" -h "$b"); l=$("$READELF" -lW "$b"); d=$("$READELF" -dW "$b")
  grep -q 'Machine:.*AArch64' <<<"$h" || { echo "FALLO $n: no es AArch64"; fallos=$((fallos+1)); }
  grep -q 'Type:.*DYN' <<<"$h" || { echo "FALLO $n: no es PIE"; fallos=$((fallos+1)); }
  grep -q '\[Requesting program interpreter: /system/bin/linker64\]' <<<"$l" ||
    { echo "FALLO $n: intérprete distinto de /system/bin/linker64"; fallos=$((fallos+1)); }
  libs=$(grep -o 'Shared library: \[[^]]*\]' <<<"$d" | sed 's/.*\[\(.*\)\]/\1/' | tr '\n' ' ')
  for x in $libs; do
    case $x in libc.so|libm.so|libdl.so|liblog.so) ;;
      *) echo "FALLO $n: necesita $x, que no es del sistema"; fallos=$((fallos+1)) ;;
    esac
  done
  mal=$(awk '$1=="LOAD" && $NF!="0x4000" && $NF!="0x10000"' <<<"$l" | wc -l)
  [[ $mal -eq 0 ]] || { echo "FALLO $n: $mal segmentos LOAD sin alinear a 16 KB"; fallos=$((fallos+1)); }
  grep -q TEXTREL <<<"$d" && { echo "FALLO $n: tiene TEXTREL"; fallos=$((fallos+1)); }
  # Nota .note.android.ident: los 4 primeros bytes son el nivel de API mínimo
  api=$(( 16#$("$READELF" -nW "$b" | grep -m1 -o 'description data: [0-9a-f]*' | awk '{print $3}') ))
  echo "OK   $n: AArch64 PIE, linker64, NEEDED: $libs· LOAD 16 KB · API $api · $(du -h "$b" | cut -f1)"
done
[[ -z $(find "$S" -name '*.so*') ]] && echo "OK   sin bibliotecas .so en el paquete" ||
  { echo "FALLO hay .so en el paquete"; fallos=$((fallos+1)); }
[[ $fallos -eq 0 ]] || exit 1

if [[ $AUTOPRUEBA -eq 1 ]]; then
  echo "== Autoprueba con los binarios de Linux (mismo paquete y mismos scripts)"
  [[ -x $BL/src/siril-cli ]] || { echo "falta $BL/src/siril-cli: ejecuta tools/build-siril-linux.sh" >&2; exit 1; }
  grep -q '#define ENABLE_RELOCATABLE_RESOURCES 1' "$BL/src/config.h" ||
    { echo "build/siril-linux no es relocatable: ejecuta tools/build-siril-linux.sh" >&2; exit 1; }
  A=$P/autoprueba/siril
  mkdir -p "$P/autoprueba"; cp -a "$S" "$A"
  cp "$BL/src/siril-cli" "$A/usr/bin/siril-cli"
  # En Linux no hay /system/fonts: el gráfico de la prueba 3 usa las fuentes de la máquina
  sed -i 's|<dir>/system/fonts</dir>|&\n\t<dir>/usr/share/fonts</dir>|' "$A/etc/fonts/fonts.conf"
  gcc -O2 -Wall -Wextra -Werror -o "$A/usr/bin/generar-tomas" "$ROOT/native/runtime/generar-tomas.c" -lm
  SH=$(command -v mksh || command -v bash)
  echo "shell: $SH"
  env -i PATH=/usr/bin:/bin "$SH" "$A/probar.sh" --conservar | sed 's/^/   /' ||
    { echo "FALLO autoprueba: probar.sh"; exit 1; }
  # Métricas completas (necesitan la verdad sin ruido y numpy: solo aquí, no en el teléfono)
  G=$A/datos/pruebas/apilado
  # Segunda ejecución del generador: da truth.fits y comprueba que las tomas salen iguales
  mkdir -p "$P/autoprueba/verdad"
  "$A/usr/bin/generar-tomas" "$S/pruebas/escena.txt" "$P/autoprueba/verdad" --verdad "$P/autoprueba/truth.fits" >/dev/null
  cmp -s "$P/autoprueba/verdad/light_007.fits" "$G/lights/light_007.fits" &&
    echo "OK   generar-tomas es determinista (misma toma 7 en dos ejecuciones)" ||
    { echo "FALLO generar-tomas no es determinista"; exit 1; }
  rm -rf "$P/autoprueba/verdad"
  python3 -I "$ROOT/tools/testdata.py" metrics "$P/autoprueba/truth.fits" "$G/lights/light_001.fits" \
    "$G/result.fit" --meta "$P/meta.json" --seq "$G/process/light_.seq" --json "$P/autoprueba/metricas.json" >/dev/null
  python3 -I - "$P/autoprueba/metricas.json" "$ROOT/data/reference/limits.json" <<'PY'
import json, sys
m, lim = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
ok = True
for k, (op, v) in lim.items():
    good = m[k] >= v if op == ">=" else m[k] <= v
    ok &= good
    print(f"{'OK  ' if good else 'FALLO'} métrica {k} = {m[k]}  (límite {op} {v})")
sys.exit(0 if ok else 1)
PY
fi

echo "== Archivo"
tar -C "$P" --owner=0 --group=0 --numeric-owner --sort=name -czf "$TAR" siril
(cd "$P" && sha256sum "$(basename "$TAR")" >"$(basename "$TAR").sha256")
tar -tzf "$TAR" >/dev/null && echo "OK   $(basename "$TAR"): $(du -h "$TAR" | cut -f1), $(tar -tzf "$TAR" | wc -l) entradas"
cat "$TAR.sha256"
