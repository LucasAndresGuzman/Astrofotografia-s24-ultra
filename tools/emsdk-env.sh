# Variables de entorno de Emscripten (versión HTML, etapa W).
# Uso: source tools/emsdk-env.sh
export EMSDK="${EMSDK:-/opt/emsdk}"
# shellcheck disable=SC1091
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1
export EM_CACHE="${EM_CACHE:-$EMSDK/upstream/emscripten/cache}"
