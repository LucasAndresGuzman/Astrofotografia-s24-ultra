#!/usr/bin/env bash
# Monta el sitio web publicable en build/sitio (W12): lo que sube GitHub Pages.
#   sitio/index.html          → redirige a app/
#   sitio/sw-aislamiento.js   service worker con COOP/COEP (Pages no deja poner cabeceras)
#   sitio/app/                la interfaz (web/app)
#   sitio/motor/              API y worker (web/motor) + motor compilado (build/siril-web)
#   sitio/ejemplo/            generar-tomas para la web + escena de las tomas de ejemplo
#   sitio/version.json        commit y versión de Siril
#   sitio/catalogos/          catálogos de estrellas para la astrometría sin conexión (G1,
#                             tools/catalogos-web.sh)
# Necesita tools/build-siril-web.sh y Emscripten.
#   tools/montar-web.sh [CARPETA]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh" >/dev/null
S="${1:-$ROOT/build/sitio}"
M="$ROOT/build/siril-web"
[[ -f $M/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }

rm -rf "$S"; mkdir -p "$S/motor" "$S/ejemplo"
cp -r "$ROOT/web/app" "$S/app"
cp "$ROOT/web/sw-aislamiento.js" "$S/"
cp "$ROOT/web/motor/siril.js" "$ROOT/web/motor/motor-worker.js" "$M/siril-motor.js" "$M/siril-motor.wasm" "$S/motor/"

# Tomas de ejemplo: el mismo generador y la misma escena que la referencia (W8, 20 tomas,
# semilla 42), compilado como módulo ES con sistema de archivos en memoria.
python3 -I "$ROOT/tools/testdata.py" escena "$S/ejemplo/escena.txt" "$ROOT/build/escena-meta.json" \
  --n 20 --seed 42 > /dev/null
emcc -O2 -Wall -Wextra -Werror -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web \
  -sALLOW_MEMORY_GROWTH=1 -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=0 \
  -sEXPORTED_RUNTIME_METHODS=FS,callMain -sINVOKE_RUN=0 \
  -o "$S/ejemplo/generar-tomas.js" "$ROOT/native/runtime/generar-tomas.c" -lm

cat > "$S/index.html" <<'HTML'
<!doctype html>
<meta charset="utf-8">
<title>COPILADOR · apilado</title>
<meta http-equiv="refresh" content="0; url=app/">
<a href="app/">COPILADOR · apilado</a>
HTML
"$ROOT/tools/catalogos-web.sh" "$S/catalogos" > /dev/null
touch "$S/.nojekyll"
SIRIL=$(git -C "$ROOT/siril" rev-parse --short HEAD)
COMMIT=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo desconocido)
printf '{"commit": "%s", "siril": "%s", "fecha": "%s"}\n' "$COMMIT" "$SIRIL" "$(date -u +%FT%TZ)" > "$S/version.json"
# la página la enseña en el pie (sin pedir version.json, que en desarrollo no existe)
sed -i "s|<meta charset=\"utf-8\">|<meta charset=\"utf-8\">\n<meta name=\"version-web\" content=\"$COMMIT\">|" "$S/app/index.html"
echo "sitio en $S ($(du -sh "$S" | cut -f1))"
