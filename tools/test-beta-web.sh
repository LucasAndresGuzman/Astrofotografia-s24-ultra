#!/usr/bin/env bash
# Prueba integral de la beta (E16): el recorrido entero con fotos de móvil sintéticas
# (tools/tomas-movil.py: 8 JPEG de 12 MP en color; 6 DNG de 3 MP con 3 oscuras), en el sitio
# publicable (tools/montar-web.sh, servido como GitHub Pages: en subcarpeta y sin cabeceras) y
# con el motor wasm real: proyecto, importar, procesar, visor, editar, exportar y descargar.
# Después comprueba los archivos descargados.
#   tools/test-beta-web.sh        (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-beta"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
python3 -I "$ROOT/tools/tomas-movil.py" "$O/tomas"
"$ROOT/tools/montar-web.sh" "$O/sitio" > /dev/null

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
RAIZ=/Astrofotografia-s24-ultra/
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --sin-aislamiento "$RAIZ=$O/sitio" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-beta-web.mjs" "http://127.0.0.1:$PUERTO${RAIZ}app/" "$O/tomas" "$O"

echo "== archivos descargados"
python3 -I - "$O" <<'PY'
import sys
import numpy as np
from PIL import Image
o = sys.argv[1]
fallos = 0
for nombre, archivo, tam in [('JPEG', 'jpeg/exportado.jpg', (4000, 3000)), ('DNG', 'dng/exportado.png', (2000, 1500))]:
    im = Image.open(f'{o}/{archivo}')
    a = np.asarray(im.convert('RGB')).astype(float)
    # estirado: el fondo queda oscuro pero no negro, y las estrellas destacan
    fondo, alto = np.median(a), np.percentile(a, 99.99)
    ok = im.size == tam and im.mode in ('RGB', 'I;16', 'RGB;16') and 5 < fondo < 140 and alto > fondo + 60
    print(f"  {'OK  ' if ok else 'FALLO'} {nombre}: {archivo} {im.size[0]}×{im.size[1]} {im.mode}, fondo {fondo:.0f}, estrellas {alto:.0f}")
    fallos += not ok
sys.exit(1 if fallos else 0)
PY
echo "E16 OK (recorrido de la beta con fotos de móvil, en el sitio publicable)"
