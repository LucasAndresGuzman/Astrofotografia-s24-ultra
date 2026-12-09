#!/usr/bin/env bash
# Bloque A6: compila native/cross/test con el cross-file de Android y
# verifica con readelf que el resultado es ELF ARM64 para Android.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
B="$ROOT/build/cross-test"
rm -rf "$B"
meson setup "$B" "$ROOT/native/cross/test" \
  --cross-file "$ROOT/native/cross/ndk-r27d.ini" \
  --cross-file "$ROOT/native/cross/android-arm64-v8a.ini" >/dev/null
ninja -C "$B" >/dev/null
fallos=0
chk() { if eval "$2"; then echo "  ok   $1"; else echo "  FALLA $1"; fallos=$((fallos+1)); fi; }
for f in "$B/hola" "$B/libholacpp.so"; do
  echo "$(basename "$f"):"
  H=$(llvm-readelf -h "$f"); P=$(llvm-readelf -lW "$f"); D=$(llvm-readelf -dW "$f")
  N=$(llvm-readelf -n "$f")
  chk "ELF64 AArch64"          'grep -q "Class:.*ELF64" <<<"$H" && grep -q "Machine:.*AArch64" <<<"$H"'
  chk "PIE/compartido (DYN)"   'grep -q "Type:.*DYN" <<<"$H"'
  chk "nota Android API 29 (NDK r27d)" 'grep -q "description data: 1d 00 00 00 72 32 37 64" <<<"$N"'
  chk "alineación 16 KB"       '! awk "/LOAD/{print \$NF}" <<<"$P" | grep -vq "0x4000"'
  chk "sin libstdc++/libc++_shared" '! grep -Eq "libc\+\+_shared|libstdc\+\+" <<<"$D"'
  [[ $f == */hola ]] && chk "intérprete /system/bin/linker64" 'grep -q "/system/bin/linker64" <<<"$P"'
done
[[ $fallos -eq 0 ]] && echo "A6 OK: ejecutables ARM64 para Android" || { echo "$fallos comprobaciones fallaron"; exit 1; }
