#!/usr/bin/env bash
# Prueba H4: la consola y el editor de scripts con el motor wasm real.
#   tools/test-consola-web.sh    (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh)
# 1. Un script escrito a mano (tools/test-consola-web.mjs lo teclea en el editor) convierte,
#    alinea y apila 8 tomas sintéticas y guarda FITS y JPG. siril-cli ejecuta el mismo texto y
#    los dos resultados se comparan píxel a píxel.
# 2. Un script con un error no empieza; uno que falla dice en qué línea; se puede cancelar.
# 3. Los ajustes, la selección y la imagen que deja la consola no llegan a las demás pantallas, y
#    «exit» no cierra el motor.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-consola"
CLI="$ROOT/build/siril-linux/src/siril-cli"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -x $CLI ]] || { echo "falta siril-cli: tools/build-siril-linux.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$O"
python3 -I "$ROOT/tools/tomas-calibracion.py" generar "$O/tomas" --luces 8 --oscuras 1 --planas 1 --bias 1 > /dev/null

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" \
  /app/="$ROOT/web/app" /motor/="$ROOT/web/motor:$ROOT/build/siril-web" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done
node "$ROOT/tools/test-consola-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/tomas/lights" "$O"

echo "== el mismo script en siril-cli"
mkdir -p "$O/cli"; cp -r "$O/tomas/lights" "$O/cli/lights"
(cd "$O/cli" && "$CLI" -s "$O/a-mano.ssf" -d . > siril.log 2>&1) || { tail -20 "$O/cli/siril.log"; echo "FALLO: siril-cli"; exit 1; }
python3 -I - "$O/web.fit" "$O/cli/resultado.fit" "$O/cli/process/luz_00001.fit" <<'PY'
import sys
import numpy as np
def leer(ruta):
    b = open(ruta, "rb").read()
    n = next(i + 1 for i in range(len(b) // 2880) if any(b[i * 2880 + j:i * 2880 + j + 8] == b"END     " for j in range(0, 2880, 80)))
    c = {b[i:i + 8].decode().strip(): b[i + 10:i + 30].decode().strip() for i in range(0, n * 2880, 80) if b[i + 8:i + 9] == b"="}
    forma = [int(c[f"NAXIS{k}"]) for k in range(int(c["NAXIS"]), 0, -1)]
    tipo = {-32: ">f4", 16: ">i2"}[int(c["BITPIX"])]
    return np.frombuffer(b, tipo, int(np.prod(forma)), n * 2880).reshape(forma).astype(float)
web, cli, toma = (leer(r) for r in sys.argv[1:4])
if web.shape != cli.shape:
    sys.exit(f"FALLO: tamaños {web.shape} y {cli.shape}")
d = np.abs(web - cli)
rango = cli.max() - cli.min()
# La alineación redondea distinto en wasm (10⁻⁷, medido en W8) y en algún píxel una toma cae al otro
# lado del umbral de rechazo: casi todos tienen que coincidir y ninguno pasar del ruido del fondo
p99, sueltos = float(np.percentile(d, 99)), float((d > 1e-5).mean())
ruido = 1.4826 * float(np.median(np.abs(cli - np.median(cli))))
# control: la comparación sí distingue una imagen apilada de una toma suelta
otra = np.abs(cli - (toma[..., :cli.shape[-2], :cli.shape[-1]] + 32768) / 65535).max()
ok = p99 <= 5e-6 and sueltos < 0.005 and d.max() < ruido and rango > 0.05 and otra > 1e-3
print(f"  {'OK  ' if ok else 'FALLO'} resultado.fit {web.shape[-1]}×{web.shape[-2]}: el 99 % de los píxeles a menos de {p99:.1e} de siril-cli; {sueltos:.2%} con otro rechazo, máximo {d.max():.1e} (ruido {ruido:.1e}; una toma suelta, {otra:.1e})")
sys.exit(0 if ok else 1)
PY
echo "H4 OK (consola y scripts con el motor real)"
