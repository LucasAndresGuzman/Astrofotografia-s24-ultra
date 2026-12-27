#!/usr/bin/env bash
# Capturas e imágenes de la ficha de tienda (I3) en fastlane/metadata/android/<idioma>/images, con
# el motor real y el sitio publicable. Las fotos son simuladas (tools/tomas-tienda.py).
#   tools/capturas-tienda.sh [CARPETA_CON_FOTOS]   (con fotos propias en JPEG, usa esas; la búsqueda
#                                                   de la astrometría es «orion»: ver TEXTOS)
# Necesita tools/build-siril-linux.sh y tools/build-siril-web.sh. Después: tools/comprobar-tienda.py
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/tienda"
CLI="$ROOT/build/siril-linux/src/siril-cli"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O/casa"
"$ROOT/tools/montar-web.sh" "$O/sitio" > /dev/null

TOMAS="${1:-}"
if [[ -z $TOMAS ]]; then
  [[ -x $CLI ]] || { echo "falta siril-cli: tools/build-siril-linux.sh" >&2; exit 1; }
  TOMAS="$O/tomas"
  for c in namedstars unnamedstars deepstars; do gunzip -c "$O/sitio/catalogos/$c.dat.gz" > "$O/$c.dat"; done
  python3 -I "$ROOT/tools/cielo-real.py" --campo "$O/campo.fit" --centro 83.6,-1.0 --escala 55.4 --tamano 1500x2000
  cat > "$O/estrellas.ssf" <<SSF
requires 1.3.0
set core.catalogue_namedstars=$O/namedstars.dat
set core.catalogue_unnamedstars=$O/unnamedstars.dat
set core.catalogue_tycho2=$O/deepstars.dat
load campo
conesearch 10.5 -out=$O/estrellas.csv
SSF
  HOME="$O/casa" "$CLI" -d "$O" -s "$O/estrellas.ssf" > "$O/estrellas.log" 2>&1 || { tail "$O/estrellas.log" >&2; exit 1; }
  python3 -I "$ROOT/tools/tomas-tienda.py" "$O/estrellas.csv" "$TOMAS"
fi

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
RAIZ=/Astrofotografia-s24-ultra/
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --sin-aislamiento "$RAIZ=$O/sitio" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done
mal=0; P=()
for i in es en; do
  node "$ROOT/tools/capturas-tienda.mjs" "http://127.0.0.1:$PUERTO${RAIZ}app/" "$TOMAS" "$ROOT/fastlane/metadata/android" $i &
  P[${#P[@]}]=$!
done
for x in "${P[@]}"; do wait "$x" || mal=1; done
exit $mal
