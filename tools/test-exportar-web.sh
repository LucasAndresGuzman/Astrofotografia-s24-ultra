#!/usr/bin/env bash
# Prueba E12: lo que exporta la página (motor wasm real) se abre bien en otros programas.
#   tools/test-exportar-web.sh    (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh;
#                                  y Python con tifffile y astropy: pip install tifffile astropy)
# 1. Una imagen lineal sintética de 2400×1600 (resultado.fit) y su versión estirada con
#    siril-cli (editado.fit), como las de un proyecto editado.
# 2. tools/test-exportar-web.mjs: en Chromium, «Exportar» en 9 casos (JPG, PNG, TIFF de 8, 16 y
#    32 bits, FITS, JPG reducido a 2048 px, y la imagen lineal en PNG y FITS); descarga cada
#    archivo. Chromium abre los JPG y PNG.
# 3. tools/exportar-verificar.py abre cada archivo con Pillow/tifffile/astropy y con
#    ImageMagick, y lo compara con el FITS de origen: tamaño, profundidad, orientación y
#    valores. Contraprueba: una imagen volteada y una comparación con el origen equivocado fallan.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-exportar"
CLI="$ROOT/build/siril-linux/src/siril-cli"
V="$ROOT/tools/exportar-verificar.py"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -x $CLI ]] || { echo "falta siril-cli: tools/build-siril-linux.sh" >&2; exit 1; }
python3 -c 'import tifffile, astropy' 2>/dev/null || { echo "faltan tifffile y astropy: pip install tifffile astropy" >&2; exit 1; }
command -v identify > /dev/null || { echo "falta ImageMagick (identify)" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O/datos"

echo "== imágenes de partida"
python3 -I "$ROOT/tools/edicion-siril.py" lineal "$O/datos/resultado.fit" --ancho 2400 --alto 1600
printf 'requires 1.4.0\nload resultado\nautostretch -linked\nsave editado\n' > "$O/datos/estirar.ssf"
(cd "$O/datos" && "$CLI" -s estirar.ssf -d . > siril.log 2>&1) || { tail -20 "$O/datos/siril.log"; echo "FALLO siril-cli"; exit 1; }
echo "  OK   resultado.fit (lineal) y editado.fit (siril-cli: autostretch)"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /prueba/="$O/datos" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

echo "== página (motor wasm)"
node "$ROOT/tools/test-exportar-web.mjs" "http://127.0.0.1:$PUERTO/" "$O"

echo "== abrir cada archivo fuera de Siril y compararlo con el origen"
fallos=0
while IFS=$'\t' read -r nombre archivo origen maxdim estirar bits; do
  args=("$O/datos/$origen.fit" "$archivo" --bits "$bits")
  [[ $maxdim != null ]] && args+=(--maxdim "$maxdim")
  [[ $estirar == true ]] && args+=(--estirar)
  if r=$(python3 "$V" "${args[@]}"); then
    echo "  OK   $nombre: $(python3 -I -c 'import json,sys; r=json.loads(sys.argv[1]); im=r["imagemagick"]; print(f"{im["formato"]} {im["ancho"]}×{im["alto"]} {im["bits"]} bits; {r["leido"]}; correlación {r["correlacion"]} (volteada {r["correlacion_volteada"]})" + (f"; diferencia media {r["diferencia_media"]}" if "diferencia_media" in r else ""))' "$r")"
  else
    echo "  FALLO $nombre: $r"; fallos=$((fallos + 1))
  fi
done < <(python3 -I -c '
import json, sys
for n, c in json.load(open(sys.argv[1])).items():
    print("\t".join([n, c["archivo"], c["origen"], str(c["maxdim"]).replace("None", "null"), str(c["estirar"]).lower(), str(c["bits"])]))
' "$O/casos.json")

# contrapruebas: la comprobación sí ve una imagen volteada y un origen equivocado
convert "$O/png.png" -flip "$O/volteada.png"
if python3 "$V" "$O/datos/editado.fit" "$O/volteada.png" > /dev/null; then
  echo "  FALLO contraprueba: no ve la imagen volteada"; fallos=$((fallos + 1))
else echo "  OK   contraprueba: una imagen volteada falla"; fi
if python3 "$V" "$O/datos/resultado.fit" "$O/tif-16.tif" > /dev/null; then
  echo "  FALLO contraprueba: el TIFF editado pasa como el lineal"; fallos=$((fallos + 1))
else echo "  OK   contraprueba: comparado con el origen equivocado falla"; fi
[[ $fallos -eq 0 ]] || { echo "$fallos fallo(s)"; exit 1; }
echo "E12 OK (los cuatro formatos se abren correctamente)"
