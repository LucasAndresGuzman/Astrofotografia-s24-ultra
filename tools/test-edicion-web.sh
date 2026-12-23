#!/usr/bin/env bash
# Prueba E10 y E11: la pantalla de edición (estirado; fondo, color y curvas) con el motor wasm
# real da el mismo resultado que siril-cli con los mismos valores.
#   tools/test-edicion-web.sh     (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh)
# 1. tools/edicion-siril.py lineal: imagen lineal sintética en color (320×200, 32 bits).
# 2. tools/test-edicion-web.mjs: en Chromium, un proyecto con ella como resultado; para cada
#    caso mueve los deslizadores, comprueba el comando, aplica y descarga el FITS editado.
# 3. siril-cli ejecuta los mismos comandos sobre la misma imagen.
# 4. Cada FITS de la página se compara píxel a píxel con el de siril-cli (tolerancia 1e-6, en
#    valores de 0 a 1). Contraprueba: dos casos distintos sí se distinguen.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-edicion"
CLI="$ROOT/build/siril-linux/src/siril-cli"
TOL=1e-6
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -x $CLI ]] || { echo "falta siril-cli: tools/build-siril-linux.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O/cli"
python3 -I "$ROOT/tools/edicion-siril.py" lineal "$O/entrada.fit"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /prueba/="$O" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

echo "== página (motor wasm)"
node "$ROOT/tools/test-edicion-web.mjs" "http://127.0.0.1:$PUERTO/" "$O"

echo "== siril-cli con los mismos comandos"
cp "$O/entrada.fit" "$O"/mascara-*.fit "$O/cli/"
python3 -I - "$O/casos.json" "$O/cli/editar.ssf" <<'PY'
import json, sys
casos = json.load(open(sys.argv[1]))
with open(sys.argv[2], 'w') as f:
    f.write('requires 1.4.0\n')
    for nombre, comandos in casos.items():
        f.write('load entrada\n' + ''.join(c + '\n' for c in comandos) + f'save cli-{nombre}\n')
PY
(cd "$O/cli" && "$CLI" -s editar.ssf -d . > siril.log 2>&1) || { tail -20 "$O/cli/siril.log"; echo "FALLO siril-cli"; exit 1; }
echo "  OK   siril-cli ejecutó $(grep -c '^load' "$O/cli/editar.ssf") casos"

echo "== comparación píxel a píxel (tolerancia $TOL)"
fallos=0
for f in "$O"/web-*.fit; do
  n=$(basename "$f" .fit); n=${n#web-}
  if r=$(python3 -I "$ROOT/tools/edicion-siril.py" comparar "$f" "$O/cli/cli-$n.fit" --tolerancia $TOL --texto); then
    echo "  OK   $n: $r"
  else
    echo "  FALLO $n: $r"; fallos=$((fallos + 1))
  fi
done
# contraprueba: la comparación distingue dos estirados distintos
if python3 -I "$ROOT/tools/edicion-siril.py" comparar "$O/web-asinh.fit" "$O/cli/cli-ght.fit" --tolerancia $TOL > /dev/null; then
  echo "  FALLO contraprueba: asinh y GHT salen iguales"; fallos=$((fallos + 1))
else
  echo "  OK   contraprueba: asinh (página) y GHT (siril-cli) se distinguen"
fi
# y que quitar el fondo (E11) cambia la imagen
if python3 -I "$ROOT/tools/edicion-siril.py" comparar "$O/web-fondo-auto.fit" "$O/cli/cli-auto-defecto.fit" --tolerancia $TOL > /dev/null; then
  echo "  FALLO contraprueba: con y sin quitar el fondo salen iguales"; fallos=$((fallos + 1))
else
  echo "  OK   contraprueba: con y sin quitar el fondo se distinguen"
fi
# la zona pintada (H3b): fuera de la máscara no cambia ni un píxel, y dentro sí
if python3 -I "$ROOT/tools/edicion-siril.py" zona "$O/cli/cli-auto-defecto.fit" "$O/web-zona-dentro.fit" "$O/mascara-zona-dentro.fit" &&
   python3 -I "$ROOT/tools/edicion-siril.py" zona "$O/cli/cli-auto-defecto.fit" "$O/web-zona-fuera.fit" "$O/mascara-zona-fuera.fit" --invertida; then
  echo "  OK   zona pintada: solo cambia la zona"
else
  echo "  FALLO zona pintada: cambia lo que no debe"; fallos=$((fallos + 1))
fi
[[ $fallos -eq 0 ]] || { echo "$fallos fallo(s)"; exit 1; }
echo "E10, E11 y H3 OK (la edición de la página da lo mismo que siril-cli)"
