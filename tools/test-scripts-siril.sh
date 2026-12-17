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

echo "== avisos de los scripts"
for f in "$O"/*.avisos; do [[ -s $f ]] && sed "s|^|  $(basename "$f" .avisos): |" "$f"; done
if ((fallos)); then echo "$fallos fallo(s)"; exit 1; fi
echo "Scripts de Siril OK (6 casos ejecutados con siril-cli)"
