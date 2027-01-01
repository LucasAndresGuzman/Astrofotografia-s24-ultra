#!/usr/bin/env bash
# Prueba de los scripts que genera la app (E6) con el Siril nativo de Linux: para varias
# combinaciones de tomas y opciones, genera un proyecto sintético (tools/tomas-calibracion.py),
# escribe el script con web/app/script-siril.js, lo ejecuta con siril-cli y mide el resultado.
#   tools/test-scripts-siril.sh [ruta/a/siril-cli]
# Comprueba que Siril acepta cada script entero, el tamaño y los canales del resultado y que
# la calibración quita el viñeteo (gradiente de fondo ~0; sin calibrar, la contraprueba, no).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SIRIL="${1:-$ROOT/build/siril-linux/src/siril-cli}"
O="$ROOT/build/scripts-siril"
rm -rf "$O"; mkdir -p "$O"
fallos=0

# caso NOMBRE "ARGS DE GENERAR" 'OPCIONES JSON' 'CONDICIÓN EN PYTHON sobre m (la medida)'
caso() {
  local nombre=$1 gen=$2 opciones=$3 condicion=$4 d="$O/$1"
  # shellcheck disable=SC2086
  python3 -I "$ROOT/tools/tomas-calibracion.py" generar "$d" $gen
  node "$ROOT/tools/script-siril.mjs" "$opciones" > "$d.ssf" 2> "$d.avisos"
  if ! "$SIRIL" -d "$d" -s "$d.ssf" > "$d.log" 2>&1 || ! grep -q 'Script execution finished successfully' "$d.log"; then
    echo "FALLO $nombre: Siril no terminó el script"; grep -iE 'error|failed' "$d.log" | tail -5; fallos=$((fallos + 1)); return
  fi
  local m
  m=$(python3 -I "$ROOT/tools/tomas-calibracion.py" medir "$d/resultado.fit")
  if python3 -I -c "import json,sys; m=json.loads(sys.argv[1]); sys.exit(0 if ($condicion) else 1)" "$m"; then
    echo "OK    $nombre: $m"
  else
    echo "FALLO $nombre: $m no cumple $condicion"; fallos=$((fallos + 1))
  fi
}

caso mono-completo "--luces 8 --oscuras 5 --planas 5 --bias 5" \
  '{"tomas":{"lights":8,"darks":5,"flats":5,"biases":5},"camara":"mono"}' \
  'm["canales"] == 1 and (m["ancho"], m["alto"]) == (240, 160) and m["bitpix"] == -32 and abs(m["gradiente"]) < 0.003'
# color sin bias (offset sintético), 2 oscuras (sin rechazo), dos pasadas con encuadre máximo,
# el 80 % mejor, setcpu y setmem
caso color-offset-dos-pasadas "--luces 6 --oscuras 2 --planas 3 --color" \
  '{"tomas":{"lights":6,"darks":2,"flats":3},"offset":1000,"alineado":"dos-pasadas","encuadre":"max","mejores":80,"peso":"wfwhm","hilos":2,"memoria":0.5}' \
  'm["canales"] == 3 and m["ancho"] > 240 and m["alto"] > 160 and abs(m["gradiente"]) < 0.003'
# maestros de una sola toma (la toma es el maestro) y apilado por mediana
caso color-una-toma-mediana "--luces 5 --oscuras 1 --planas 1 --bias 1 --color" \
  '{"tomas":{"lights":5,"darks":1,"flats":1,"biases":1},"metodo":"mediana"}' \
  'm["canales"] == 3 and (m["ancho"], m["alto"]) == (240, 160) and abs(m["gradiente"]) < 0.003'
# sin alinear y suma, solo planas y bias (las luces se calibran con bias y plana)
caso mono-sin-alinear-suma "--luces 4 --planas 3 --bias 3" \
  '{"tomas":{"lights":4,"flats":3,"biases":3},"camara":"mono","alineado":"no","metodo":"suma","voltear":false}' \
  'm["canales"] == 1 and abs(m["gradiente"]) < 0.003'
# ajustes de E13: a la mitad de resolución (después de calibrar y revelar) y en 16 bits
caso color-mitad-16bits "--luces 6 --oscuras 3 --planas 3 --bias 3 --color --tamano 480x320" \
  '{"tomas":{"lights":6,"darks":3,"flats":3,"biases":3},"escala":0.5,"modoBits":16,"bits32":false,"hilos":2,"memoria":0.5}' \
  'm["canales"] == 3 and (m["ancho"], m["alto"]) == (240, 160) and m["bitpix"] == 16 and abs(m["gradiente"]) < 0.003'
# contraprueba: sin calibrar, el viñeteo se queda
caso contraprueba-sin-calibrar "--luces 8" \
  '{"tomas":{"lights":8},"camara":"mono"}' \
  'm["gradiente"] > 0.01'

# E18c: con 8 tomas, un satélite en una de ellas desaparece con el rechazo automático; sin rechazo, se
# queda (contraprueba). Y las trazas de fotos JPEG salen en 32 bits, no saturadas (modoBits como en la
# app: Siril recuerda el set16bits del caso anterior).
python3 -I - "$ROOT/tools" "$O" <<'PY'
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, sys.argv[1])
from importlib import import_module
T, O = import_module("tomas-calibracion"), sys.argv[2]
rng = np.random.default_rng(3)
yy, xx = np.mgrid[:200, :300]
cielo = sum(rng.uniform(1500, 15000) * np.exp(-((xx - rng.uniform(5, 295)) ** 2 + (yy - rng.uniform(5, 195)) ** 2) / 5) for _ in range(60))
for d in ("satelite", "satelite-sin-rechazo", "trazas-jpeg"):
    os.makedirs(f"{O}/{d}/lights")
for i in range(8):
    a = 6000 + cielo + rng.normal(0, 300, cielo.shape)
    if i == 1:
        a[100:103, 20:280] += 1800   # seis veces el ruido
    for d in ("satelite", "satelite-sin-rechazo"):
        T.escribir_fits(f"{O}/{d}/lights/light_{i + 1:03d}.fit", a)
    Image.fromarray(np.clip(a / 257, 0, 255).astype(np.uint8)).convert("RGB").save(f"{O}/trazas-jpeg/lights/light_{i + 1:03d}.jpg", quality=92)
PY
guion() { node "$ROOT/tools/script-siril.mjs" "$2" > "$O/$1.ssf" 2> "$O/$1.avisos"; "$SIRIL" -d "$O/$1" -s "$O/$1.ssf" > "$O/$1.log" 2>&1 || { echo "FALLO $1: Siril no terminó"; fallos=$((fallos + 1)); }; }
guion satelite '{"tomas":{"lights":8},"camara":"mono"}'
guion satelite-sin-rechazo '{"tomas":{"lights":8},"camara":"mono","rechazo":"ninguno"}'
guion trazas-jpeg '{"tomas":{"lights":8},"camara":"rgb","alineado":"no","metodo":"max","modoBits":32}'
python3 -I - "$ROOT/tools" "$O" <<'PY' || fallos=$((fallos + 1))
import sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from importlib import import_module
leer, O, mal = import_module("tomas-calibracion").leer_fits, sys.argv[2], 0
def trazo(d):   # brillo del trazo, en ruidos del fondo
    a = leer(f"{O}/{d}/resultado.fit")[0].squeeze()
    m = np.median(a)
    return max((np.median(f[101:102, 40:260]) - m) / (1.4826 * np.median(np.abs(a - m))) for f in (a, a[::-1]))
con, sin = trazo("satelite"), trazo("satelite-sin-rechazo")
ok = con < 0.4 and sin > 1.5; mal |= not ok
print(f"{'OK   ' if ok else 'FALLO'} satélite en 1 de 8 tomas: queda en {con:.2f} ruidos; sin rechazo, {sin:.2f}")
a, cab = leer(f"{O}/trazas-jpeg/resultado.fit")
ok = cab["BITPIX"] == "-32" and a.max() <= 1 and 0.05 < np.median(a) < 0.3; mal |= not ok
print(f"{'OK   ' if ok else 'FALLO'} trazas de JPEG: {cab['BITPIX']} bits, fondo {np.median(a):.3f}, máximo {a.max():.3f}")
sys.exit(int(mal))
PY

echo "== avisos de los scripts"
for f in "$O"/*.avisos; do [[ -s $f ]] && sed "s|^|  $(basename "$f" .avisos): |" "$f"; done
if ((fallos)); then echo "$fallos fallo(s)"; exit 1; fi
echo "Scripts de Siril OK (9 casos ejecutados con siril-cli)"
