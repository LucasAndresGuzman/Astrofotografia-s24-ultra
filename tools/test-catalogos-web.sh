#!/usr/bin/env bash
# Prueba G1: los catálogos de estrellas se descargan al disco del navegador (OPFS), se
# comprueban y Siril los usa sin conexión. Prepara los catálogos (tools/catalogos-web.sh) y
# una imagen con astrometría centrada en las Pléyades (11° × 8°), y tools/test-catalogos-web.mjs
# los descarga en Chromium con web/app/catalogos.js y lanza «conesearch» en el motor wasm real.
#   tools/test-catalogos-web.sh      (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-catalogos"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
"$ROOT/tools/catalogos-web.sh" "$O/catalogos"

# FITS de 2000×1500 con WCS: centro en las Pléyades (RA 56,75°, Dec +24,12°), 20″ por píxel
python3 -I - "$O/wcs.fit" <<'EOF'
import sys
tarjetas = [
    ('SIMPLE', 'T'), ('BITPIX', 16), ('NAXIS', 2), ('NAXIS1', 2000), ('NAXIS2', 1500),
    ('CTYPE1', "'RA---TAN'"), ('CTYPE2', "'DEC--TAN'"), ('CRVAL1', 56.75), ('CRVAL2', 24.12),
    ('CRPIX1', 1000.5), ('CRPIX2', 750.5), ('CD1_1', -20 / 3600), ('CD1_2', 0.0),
    ('CD2_1', 0.0), ('CD2_2', 20 / 3600), ('EQUINOX', 2000.0), ('RADESYS', "'ICRS'"),
]
cab = ''.join(f'{k:<8}= {str(v):>20}'.ljust(80) for k, v in tarjetas) + 'END'.ljust(80)
cab = cab.ljust(-(-len(cab) // 2880) * 2880)
datos = bytes(2000 * 1500 * 2)
with open(sys.argv[1], 'wb') as f:
    f.write(cab.encode('ascii') + datos + bytes(-len(datos) % 2880))
EOF

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" /app/="$ROOT/web/app" \
  /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /catalogos/="$O/catalogos" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-catalogos-web.mjs" "http://127.0.0.1:$PUERTO" "$O"
echo "G1 OK (catálogos descargados al navegador, verificados y usados por Siril sin conexión)"
