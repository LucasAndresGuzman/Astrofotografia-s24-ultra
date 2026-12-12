#!/usr/bin/env bash
# push-and-run.sh — C4/C5: prueba el paquete de siril-cli en un teléfono conectado por USB.
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Requisitos en el ordenador: adb (Android platform-tools) y el teléfono con la depuración
# USB activada y autorizada. Funciona en Linux, macOS y Windows (Git Bash o WSL).
# Uso: tools/push-and-run.sh [siril-android-arm64.tar.gz] [--conservar]
#   copia el paquete a /data/local/tmp/siril, ejecuta probar.sh y trae datos/informe a
#   ./informe-galaxy/ (resumen.txt, registros de Siril, perfil.png, light_.seq).
set -uo pipefail
TAR=${1:-build/paquete/siril-android-arm64.tar.gz}
EXTRA=${2:-}
DEST=/data/local/tmp
command -v adb >/dev/null || { echo "No encuentro adb: instala Android platform-tools."; exit 1; }
[ -f "$TAR" ] || { echo "No encuentro $TAR"; exit 1; }

estado=$(adb get-state 2>&1)
if [ "$estado" != "device" ]; then
  echo "El teléfono no está listo para adb ($estado)."
  echo "Revisa: cable USB de datos, Opciones de desarrollador > Depuración USB, y acepta"
  echo "en el teléfono el aviso 'Permitir depuración USB'."
  exit 1
fi
echo "Teléfono: $(adb shell getprop ro.product.model | tr -d '\r') · Android $(adb shell getprop ro.build.version.release | tr -d '\r')"
abi=$(adb shell getprop ro.product.cpu.abi | tr -d '\r')
[ "$abi" = arm64-v8a ] || { echo "Este paquete es para arm64-v8a y el teléfono es $abi"; exit 1; }

echo "== Copiando el paquete ($(du -h "$TAR" | cut -f1))"
adb push "$TAR" "$DEST/siril-android-arm64.tar.gz" || exit 1
adb shell "cd $DEST && rm -rf siril && tar xzf siril-android-arm64.tar.gz && rm siril-android-arm64.tar.gz" || exit 1

echo "== Ejecutando las pruebas en el teléfono (unos minutos)"
adb shell "cd $DEST/siril && sh probar.sh $EXTRA"
rc=$?

echo "== Trayendo el informe a ./informe-galaxy"
rm -rf informe-galaxy
adb pull "$DEST/siril/datos/informe" informe-galaxy >/dev/null && echo "listo: informe-galaxy/resumen.txt"
[ $rc -eq 0 ] && echo "Todas las pruebas OK." || echo "Hubo fallos: envía la carpeta informe-galaxy."
exit $rc
