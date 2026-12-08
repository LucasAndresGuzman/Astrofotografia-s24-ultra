#!/usr/bin/env bash
# Instala el SDK y el NDK de Android necesarios para el proyecto (bloque A2).
# Idempotente: si algo ya está instalado, lo omite.
#
# Uso: tools/setup-android-sdk.sh            (instala en $ANDROID_HOME o /opt/android-sdk)
# Después: source tools/android-env.sh
set -euo pipefail

ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
CMDLINE_TOOLS_ZIP="commandlinetools-linux-17093898_latest.zip"
CMDLINE_TOOLS_SHA1="${CMDLINE_TOOLS_SHA1:-}"   # opcional: verificar descarga
PLATFORM="platforms;android-35"
BUILD_TOOLS="build-tools;35.0.0"
NDK_VERSION="27.3.13750724"                     # NDK r27d (LTS)
CMAKE_VERSION="3.31.6"

mkdir -p "$ANDROID_HOME"
SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"

if [ ! -x "$SDKM" ]; then
  echo ">> Descargando cmdline-tools…"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/ct.zip" "https://dl.google.com/android/repository/$CMDLINE_TOOLS_ZIP"
  if [ -n "$CMDLINE_TOOLS_SHA1" ]; then echo "$CMDLINE_TOOLS_SHA1  $tmp/ct.zip" | sha1sum -c -; fi
  unzip -q "$tmp/ct.zip" -d "$tmp"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  rm -rf "$ANDROID_HOME/cmdline-tools/latest"
  mv "$tmp/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$tmp"
fi

echo ">> Aceptando licencias…"
yes | "$SDKM" --sdk_root="$ANDROID_HOME" --licenses >/dev/null || true

echo ">> Instalando paquetes…"
"$SDKM" --sdk_root="$ANDROID_HOME" --install \
  "platform-tools" "$PLATFORM" "$BUILD_TOOLS" "ndk;$NDK_VERSION" "cmake;$CMAKE_VERSION" \
  | grep -v '^\[=*' || true

echo ">> Instalado:"
"$SDKM" --sdk_root="$ANDROID_HOME" --list_installed 2>/dev/null | sed -n '/Installed packages/,$p'
