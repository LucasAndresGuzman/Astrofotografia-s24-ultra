#!/usr/bin/env bash
# Prueba E8: la pantalla de procesado con el motor wasm real. Genera un proyecto sintético
# (tools/tomas-calibracion.py: luces con viñeteo, gradiente y señal térmica + bias, oscuras y
# planas), lo importa por la interfaz, lo procesa en «Procesar» (Siril trabaja en la carpeta del
# proyecto en OPFS), descarga el FITS y mide que la calibración quitó el viñeteo, como en E6.
#   tools/test-procesado-web.sh        (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-procesado"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
python3 -I "$ROOT/tools/tomas-calibracion.py" generar "$O/tomas" --luces 8 --oscuras 5 --planas 5 --bias 5

# E18b: dos fotos malas, una movida y otra sin estrellas
mkdir -p "$O/malas"
python3 -I - "$ROOT/tools" "$O" <<'PY'
import sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from importlib import import_module
T, O = import_module("tomas-calibracion"), sys.argv[2]
a, _ = T.leer_fits(f"{O}/tomas/lights/light_006.fit")
T.escribir_fits(f"{O}/malas/light_movida.fit", sum(np.roll(a, k, 1) for k in range(4)) / 4)
T.escribir_fits(f"{O}/malas/light_nubes.fit", 1700 + np.random.default_rng(1).normal(0, 30, a.shape))
PY

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

node "$ROOT/tools/test-procesado-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/tomas" "$O"

echo "== FITS descargado"
python3 -I "$ROOT/tools/tomas-calibracion.py" medir "$O/resultado.fit" | tee "$O/medida.txt"
python3 -I - "$O/medida.txt" <<'PY'
import json, sys
m = json.load(open(sys.argv[1]))
ok = m["canales"] == 1 and (m["ancho"], m["alto"]) == (240, 160) and abs(m["gradiente"]) < 0.003
print(f"  {'OK  ' if ok else 'FALLO'} mono 240×160, gradiente {m['gradiente']} (límite |g| < 0.003: viñeteo corregido)")
sys.exit(0 if ok else 1)
PY

# E18a: las opciones de apilado, igual que siril-cli con el script que enseña la página.
# En la web de GitHub no hay siril-cli: allí se queda en lo que comprueba el .mjs.
CLI="$ROOT/build/siril-linux/src/siril-cli"
if [[ -x $CLI ]]; then
  echo "== opciones de apilado en siril-cli"
  for c in mejores-recortadas trazas; do
    mkdir -p "$O/cli-$c"; cp -r "$O/tomas/." "$O/cli-$c/"
    mkdir -p "$O/cli-$c/process" "$O/cli-$c/masters"
    sed -E "s#^cd \"?/opfs/proyectos/[^\"]*\"?\$#cd $O/cli-$c#" "$O/$c.ssf" > "$O/cli-$c/a.ssf"
    (cd "$O/cli-$c" && "$CLI" -s a.ssf -d . > siril.log 2>&1) || { tail -20 "$O/cli-$c/siril.log"; echo "FALLO: siril-cli ($c)"; exit 1; }
  done
  python3 -I - "$ROOT/tools" "$O" <<'PY'
import sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from importlib import import_module
leer = import_module("tomas-calibracion").leer_fits
O, mal, imagenes = sys.argv[2], 0, {}
for c in ("mejores-recortadas", "trazas"):
    web, cli = (leer(f"{O}/{r}")[0].astype(float) for r in (f"{c}.fit", f"cli-{c}/resultado.fit"))
    imagenes[c] = cli
    if web.shape != cli.shape:
        print(f"  FALLO {c}: tamaños {web.shape} y {cli.shape}"); mal = 1; continue
    # Al recortar, el límite cae justo en el borde de una toma, y ahí el redondeo del wasm decide si
    # esa fila existe (docs/notas/e18-opciones-apilado.md): cambia el borde y, con la normalización,
    # algún rechazo suelto. Lo demás es idéntico, y las trazas, que no se alinean, lo son del todo.
    d, ruido = np.abs(web - cli), 1.4826 * float(np.median(np.abs(cli - np.median(cli))))
    sueltos, lejos = float((d > 2e-5).mean()), float((d > ruido).mean())
    ok = np.ptp(cli) > 0.05 and (d.max() == 0 if c == "trazas" else sueltos < 0.02 and lejos < 0.002)
    mal |= not ok
    print(f"  {'OK  ' if ok else 'FALLO'} {c}: {web.shape[-1]}×{web.shape[-2]} igual que siril-cli ({sueltos:.2%} de píxeles distintos, {lejos:.2%} más que el ruido, máximo {d.max():.1e})")
sys.exit(int(mal))
PY
fi
echo "E8, E9 y E18a OK (procesado real en la carpeta del proyecto, opciones de apilado y visor)"
