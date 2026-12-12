#!/usr/bin/env bash
# Instala Emscripten (emsdk) con versión fija para la versión HTML (bloque W1).
# Idempotente. Uso: tools/setup-emsdk.sh   (instala en $EMSDK o /opt/emsdk)
# Después: source tools/emsdk-env.sh
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
EMSDK="${EMSDK:-/opt/emsdk}"
EM_VERSION=7.0.5          # emsdk recomendado el 2026-12-12 (emscripten-releases 0c579737e35d)
if [[ ! -d $EMSDK/.git ]]; then
  git clone -q https://github.com/emscripten-core/emsdk.git "$EMSDK"
fi
git -C "$EMSDK" fetch -q --depth 1 origin tag "$EM_VERSION" 2>/dev/null || true
git -C "$EMSDK" -c advice.detachedHead=false checkout -q "$EM_VERSION" 2>/dev/null ||
  echo "aviso: no se pudo fijar emsdk en la etiqueta $EM_VERSION; se usa la copia actual"
"$EMSDK/emsdk" install "$EM_VERSION"
"$EMSDK/emsdk" activate "$EM_VERSION" >/dev/null
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
emcc --version | head -1
