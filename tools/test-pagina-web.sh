#!/usr/bin/env bash
# Prueba W10: la página de apilado (web/app) de extremo a extremo en Chromium, en vista móvil
# y de escritorio, con capturas en build/prueba-pagina/<vista>/. Mide el FITS descargado con
# los límites de data/reference/limits.json y comprueba el PNG.
#   [SITIO=1] tools/test-pagina-web.sh
# SITIO=1 (W12): prueba el sitio publicable (tools/montar-web.sh) como lo serviría GitHub
# Pages: bajo /Astrofotografia-s24-ultra/ y sin cabeceras COOP/COEP (las pone el service
# worker); en móvil usa las tomas de ejemplo de la página, que deben dar el mismo FITS.
# Necesita tools/build-siril-web.sh y las tomas de tools/run-reference-wasm.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W="$ROOT/build/referencia-wasm"
O="$ROOT/build/prueba-pagina"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -f $W/wasm/lights/light_001.fits ]] || { echo "faltan las tomas: tools/run-reference-wasm.sh" >&2; exit 1; }

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
rm -rf "$O"; mkdir -p "$O"
if [[ ${SITIO:-0} == 1 ]]; then
  "$ROOT/tools/montar-web.sh" "$O/sitio"
  RAIZ=/Astrofotografia-s24-ultra/
  node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --sin-aislamiento "$RAIZ=$O/sitio" > "$O/servidor.log" 2>&1 &
  URL="http://127.0.0.1:$PUERTO$RAIZ"; MODO=--ejemplo-movil
else
  node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
    /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" > "$O/servidor.log" 2>&1 &
  URL="http://127.0.0.1:$PUERTO/app/"; MODO=
fi
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-pagina-web.mjs" "$URL" "$W/wasm/lights" "$O" $MODO

for vista in movil escritorio; do
  D="$O/$vista"
  echo "== $vista: archivos descargados"
  python3 -I - "$D/apilado-estirado.png" <<'PY'
import struct, sys
d = open(sys.argv[1], "rb").read()
assert d[:8] == b"\x89PNG\r\n\x1a\n" and d[12:16] == b"IHDR", "no es un PNG"
ancho, alto, prof, color = struct.unpack(">IIBB", d[16:26])
ok = (ancho, alto, prof, color) == (1200, 800, 16, 2)
print(f"  {'OK   ' if ok else 'FALLO'} PNG {ancho}×{alto}, {prof} bits, {'RGB' if color == 2 else color} ({len(d)} bytes)")
sys.exit(0 if ok else 1)
PY
  # testdata.py metrics necesita la .seq de la alineación para los errores de giro y
  # desplazamiento: sin ella mide solo el apilado (ruido y píxeles calientes)
  python3 -I "$ROOT/tools/testdata.py" metrics "$W/wasm/truth.fits" "$W/wasm/lights/light_001.fits" \
    "$D/apilado.fit" --meta "$W/meta.json" --json "$D/metrics.json" > /dev/null
  python3 -I - "$D/metrics.json" "$ROOT/data/reference/limits.json" "$W/wasm/metrics.json" <<'PY'
import json, sys
m, lim, w8 = (json.load(open(a)) for a in sys.argv[1:4])
ok = True
for k, (op, v) in lim.items():
    if k not in m or m[k] is None:
        continue
    good = m[k] >= v if op == ">=" else m[k] <= v
    ok &= good
    print(f"  {'OK   ' if good else 'FALLO'} {k} = {m[k]}  (límite {op} {v})")
dif = [k for k in m if k in w8 and m[k] != w8[k]]
print("  métricas del FITS idénticas a W8" if not dif else f"  distintas de W8: {dif}")
sys.exit(0 if ok else 1)
PY
done
[[ ${SITIO:-0} == 1 ]] && echo "W12 OK (sitio como en GitHub Pages)" || echo "W10 OK"
