#!/usr/bin/env bash
# test-qemu.sh — C4b: ejecuta el paquete de Android en la nube con qemu-user y el sistema real
# de Android 15 (cargador linker64, bionic, mksh, toybox y awk de la imagen oficial del
# emulador, descargada de dl.google.com y verificada con su SHA-1).
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Solo la CPU es emulada: el núcleo es el de la máquina (no el de Samsung), sin SELinux ni
# servicio de propiedades. Necesita root (binfmt_misc), qemu-user-static, debugfs y unzip.
# Uso: tools/test-qemu.sh [paquete.tar.gz]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TAR=${1:-$ROOT/build/paquete/siril-android-arm64.tar.gz}
Q=$ROOT/build/qemu
R=$Q/raiz
IMG_URL=https://dl.google.com/android/repository/sys-img/android/arm64-v8a-35_r02.zip
IMG_SHA1=2026a06409db630b56711afdbffb457c1dbaed49   # de sys-img/android/sys-img2-3.xml
QEMU=/usr/bin/qemu-aarch64-static
for h in "$QEMU" debugfs unzip; do command -v "$h" >/dev/null || { echo "falta $h (apt install qemu-user-static e2fsprogs unzip)"; exit 1; }; done
[[ -f $TAR ]] || { echo "falta $TAR: ejecuta tools/build-paquete.sh"; exit 1; }

if [[ ! -f $R/.listo ]]; then
  echo "== Raíz de Android 15 (imagen oficial del emulador, API 35)"
  rm -rf "$Q"; mkdir -p "$Q"
  curl -sS --fail -o "$Q/img.zip" "$IMG_URL"
  echo "$IMG_SHA1  $Q/img.zip" | sha1sum -c --quiet
  unzip -q -o "$Q/img.zip" arm64-v8a/system.img arm64-v8a/build.prop -d "$Q"
  # system.img es un disco GPT con "vbmeta" y "super" (particiones dinámicas): "super"
  # empieza en el sector 4096; de ella sale la partición lógica "system" (ext4)
  python3 -I "$ROOT/tools/lpunpack.py" "$Q/arm64-v8a/system.img" $((4096 * 512)) "$Q" system >/dev/null
  mkdir -p "$R/apex/com.android.runtime" "$R/linkerconfig" "$R/data/local/tmp"
  debugfs -R "rdump /system $R" "$Q/system.img" 2>/dev/null
  debugfs -R "dump /system/apex/com.android.runtime.apex $Q/runtime.apex" "$Q/system.img" 2>/dev/null
  unzip -q -o "$Q/runtime.apex" apex_payload.img -d "$Q"
  debugfs -R "rdump / $R/apex/com.android.runtime" "$Q/apex_payload.img" 2>/dev/null
  # Enlaces absolutos (/apex/...) → relativos, para que qemu los resuelva dentro de la raíz
  find "$R" -type l | while read -r l; do
    t=$(readlink "$l")
    if [[ $t == /* ]]; then ln -sfn "$(realpath -m --relative-to="$(dirname "$l")" "$R$t")" "$l"; fi
  done
  cp "$Q/arm64-v8a/build.prop" "$R/build.prop.emulador"
  rm -f "$Q/img.zip" "$Q/system.img" "$Q/runtime.apex" "$Q/apex_payload.img" "$Q/arm64-v8a/system.img"
  touch "$R/.listo"
fi
grep -E '^ro.build.version.(release|sdk|security_patch)=' "$R/build.prop.emulador" | tr '\n' ' '; echo

# Configuración del cargador: en el teléfono la genera linkerconfig al arrancar; aquí, una
# mínima como la sección "unrestricted" de /data/local/tmp
cat >"$R/linkerconfig/ld.config.txt" <<CFG
dir.system = /system/bin/
dir.unrestricted = /data/local/tmp/
dir.unrestricted = $R/system/bin/
dir.unrestricted = $R/data/local/tmp/
[system]
namespace.default.search.paths = /system/\${LIB}
[unrestricted]
namespace.default.search.paths = /system/\${LIB}:/odm/\${LIB}:/vendor/\${LIB}
CFG

# binfmt_misc: los ejecutables ARM64 se lanzan con qemu de forma transparente, también los que
# arranca el mksh de Android (siril-cli, generar-tomas, toybox, awk)
B=/proc/sys/fs/binfmt_misc
[[ -f $B/register ]] || mount -t binfmt_misc binfmt_misc "$B"
[[ -f $B/qemu-aarch64 ]] || printf '%s' ':qemu-aarch64:M::\x7fELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x02\x00\xb7\x00:\xff\xff\xff\xff\xff\xff\xff\x00\xff\xff\xff\xff\xff\xff\xff\xff\xfe\xff\xff\xff:'"$QEMU"':F' >"$B/register"

# qemu 8.2 traduce openat/stat a la raíz de Android pero no faccessat: cairo comprueba con
# access() que la fuente existe y fallaba con "file not found" (en el teléfono no pasa). Así
# /system/fonts también existe en la máquina, apuntando a las fuentes de Android 15.
if [[ ! -e /system ]]; then mkdir /system; fi
if [[ ! -e /system/fonts || -L /system/fonts ]]; then ln -sfn "$R/system/fonts" /system/fonts
else echo "AVISO: /system/fonts ya existe en esta máquina; el gráfico de la prueba 3 puede no ser fiel"; fi

echo "== probar.sh con el sh, toybox y awk de Android"
# Ruta larga a propósito (> 79 caracteres hasta los temporales): así se encontró el fallo de
# io_wave.c que corrige el parche 0006
P=$R/data/local/tmp
rm -rf "$P/siril"; tar -C "$P" -xzf "$TAR"
set +e
( cd "$P/siril" && env -i QEMU_LD_PREFIX="$R" PATH="$R/system/bin" "$R/system/bin/sh" probar.sh --conservar ) \
  2>&1 | grep -v 'linker configuration' | tee "$Q/probar.txt"
rc=${PIPESTATUS[0]}
set -e

if [[ -f $ROOT/build/paquete/autoprueba/truth.fits && -f $P/siril/datos/pruebas/apilado/result.fit ]]; then
  echo "== Métricas completas (como en la autoprueba de Linux)"
  G=$P/siril/datos/pruebas/apilado
  python3 -I "$ROOT/tools/testdata.py" metrics "$ROOT/build/paquete/autoprueba/truth.fits" \
    "$G/lights/light_001.fits" "$G/result.fit" --meta "$ROOT/build/paquete/meta.json" \
    --seq "$G/process/light_.seq" --json "$Q/metricas.json" >/dev/null
  python3 -I -c 'import json,sys; m=json.load(open(sys.argv[1])); print(" · ".join(f"{k} {v}" for k,v in m.items()))' "$Q/metricas.json"
fi
exit $rc
