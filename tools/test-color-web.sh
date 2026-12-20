#!/usr/bin/env bash
# Prueba G3: la corrección fotométrica de color (pcc) del motor wasm da lo mismo que siril-cli.
# tools/test-color-web.mjs pinta una foto en color del cielo de verdad con un tinte conocido, la
# resuelve y la corrige con el motor wasm y los catálogos de G1 (tiene que deshacer el tinte).
# Luego se compara con siril-cli:
#   - si está compilado (tools/build-siril-linux.sh), corre los mismos comandos sobre la misma
#     foto y compara los factores, el fondo y los píxeles de la imagen corregida;
#   - si no (en CI, el trabajo web), compara con tools/referencia-pcc.json, lo que dio siril-cli
#     (ACTUALIZAR_REFERENCIA=1 lo reescribe).
# G3b: lo mismo desde la app (Astrometría y Editar con «Color fotométrico: PCC»): siril-cli repite
# los comandos de Editar sobre el resultado que resolvió la app y tiene que dar el mismo editado.fit.
#   tools/test-color-web.sh      (necesita tools/build-siril-web.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-color"
D="$O/datos"
CLI="$ROOT/build/siril-linux/src/siril-cli"
REF="$ROOT/tools/referencia-pcc.json"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
rm -rf "$O"; mkdir -p "$D"
"$ROOT/tools/catalogos-web.sh" "$O/catalogos"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --subidas "$D" /app/="$ROOT/web/app" \
  /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /catalogos/="$O/catalogos" /datos/="$D" \
  > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

echo "== pcc con el motor wasm"
node "$ROOT/tools/test-color-web.mjs" "http://127.0.0.1:$PUERTO" "$D"

echo "== comparación con siril-cli"
if [[ -x $CLI ]]; then
  K="$ROOT/build/catalogos-cache"
  cat > "$D/nativo.ssf" <<EOF
requires 1.2.0
set core.catalogue_namedstars=$K/kstars-data/usr/share/kstars/namedstars.dat
set core.catalogue_unnamedstars=$K/kstars-data/usr/share/kstars/unnamedstars.dat
set core.catalogue_tycho2=$K/kstars-data-extra-tycho2/usr/share/kstars/deepstars.dat
load color
$(cat "$D/platesolve.txt")
save resuelta-nativo
pcc
save color-pcc-nativo
EOF
  "$CLI" -d "$D" -s "$D/nativo.ssf" > "$D/pcc-nativo.log" 2>&1 || { tail -20 "$D/pcc-nativo.log"; exit 1; }
  # G3b: lo que hizo Editar (pcc y la edición) sobre el resultado que resolvió la app
  { head -4 "$D/nativo.ssf"; echo "load resultado-web"
    python3 -I -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["comandos"]))' "$D/editar-web.json"
    echo "save editado-nativo"; } > "$D/editar-nativo.ssf"
  "$CLI" -d "$D" -s "$D/editar-nativo.ssf" > "$D/editar-nativo.log" 2>&1 || { tail -20 "$D/editar-nativo.log"; exit 1; }
fi
python3 -I - "$D" "$REF" "${ACTUALIZAR_REFERENCIA:-0}" <<'EOF'
import json, os, re, sys
import numpy as np
d, ref, actualizar = sys.argv[1], sys.argv[2], sys.argv[3] == '1'

def leer_log(ruta):
    t = open(ruta, encoding='utf-8', errors='replace').read().split('After renormalization')[1]
    return {'factores': [float(re.search(rf'K{c}: *([-+0-9.eE]+)', t)[1]) for c in range(3)],
            'fondo': [float(re.search(rf'B{c}: *([-+0-9.eE]+)', t)[1]) for c in range(3)]}

def leer_fits(ruta):
    b = open(ruta, 'rb').read()
    tarjetas, i = {}, 0
    while True:
        t = b[i:i + 80].decode('latin1'); i += 80
        if t.startswith('END'):
            break
        if t[8] == '=':
            tarjetas[t[:8].strip()] = t[10:].split('/')[0].strip()
    i = -(-i // 2880) * 2880
    forma = [int(tarjetas[f'NAXIS{k}']) for k in range(int(tarjetas['NAXIS']), 0, -1)]
    assert tarjetas['BITPIX'] == '-32', tarjetas['BITPIX']
    return np.frombuffer(b, '>f4', count=int(np.prod(forma)), offset=i).reshape(forma)

web = json.load(open(os.path.join(d, 'pcc-web.json')))
fallos = 0
def ok(c, que, detalle=''):
    global fallos
    print(f"  {'OK  ' if c else 'FALLO'} {que}" + (f' ({detalle})' if detalle else ''))
    fallos += not c

nativo_log = os.path.join(d, 'pcc-nativo.log')
if os.path.exists(nativo_log):
    n = leer_log(nativo_log)
    dk = max(abs(a - b) for a, b in zip(web['factores'], n['factores']))
    df = max(abs(a - b) for a, b in zip(web['fondo'], n['fondo']))
    ok(dk <= 0.001 and df <= 1e-5, 'mismos factores y fondo que siril-cli',
       f"siril-cli {' / '.join(f'{k:.3f}' for k in n['factores'])}, wasm {' / '.join(f'{k:.3f}' for k in web['factores'])}; fondo ±{df:.1e}")
    a, b = leer_fits(os.path.join(d, 'color-pcc-web.fit')), leer_fits(os.path.join(d, 'color-pcc-nativo.fit'))
    dif = np.abs(a.astype(np.float64) - b)
    ok(a.shape == b.shape and dif.max() < 1e-3 and dif.mean() < 1e-5, 'misma imagen corregida que siril-cli',
       f'{a.shape[2]}×{a.shape[1]}×{a.shape[0]}, diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}')
    # G3b: Editar con PCC = siril-cli con los mismos comandos sobre el mismo resultado
    ed, ne = json.load(open(os.path.join(d, 'editar-web.json'))), leer_log(os.path.join(d, 'editar-nativo.log'))
    dk = max(abs(a - b) for a, b in zip(ed['factores'], ne['factores']))
    a, b = leer_fits(os.path.join(d, 'editado-web.fit')), leer_fits(os.path.join(d, 'editado-nativo.fit'))
    dif = np.abs(a.astype(np.float64) - b)
    ok(dk <= 0.001 and a.shape == b.shape and dif.max() < 1e-3 and dif.mean() < 1e-5, 'Editar con PCC: lo mismo que siril-cli',
       f"{' → '.join(ed['comandos'])}; factores ±{dk:.0e}; píxeles: diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}")
    if actualizar:
        json.dump({'nota': 'pcc de siril-cli sobre la foto de tools/test-color-web.sh (G3)', **n}, open(ref, 'w'), indent=1)
        open(ref, 'a').write('\n')
        print(f'  referencia escrita en {ref}')
else:
    n = json.load(open(ref))
    dk = max(abs(a - b) for a, b in zip(web['factores'], n['factores']))
    df = max(abs(a - b) for a, b in zip(web['fondo'], n['fondo']))
    ok(dk <= 0.002 and df <= 1e-4, 'mismos factores y fondo que siril-cli (referencia guardada)',
       f"siril-cli {' / '.join(f'{k:.3f}' for k in n['factores'])}, wasm {' / '.join(f'{k:.3f}' for k in web['factores'])}")
    ed = json.load(open(os.path.join(d, 'editar-web.json')))
    dk = max(abs(a - b) for a, b in zip(ed['factores'], n['factores']))
    ok(dk <= 0.002, 'Editar con PCC: mismos factores que siril-cli (referencia guardada)', ' / '.join(f'{k:.3f}' for k in ed['factores']))
sys.exit(1 if fallos else 0)
EOF
echo "G3 OK (pcc del motor wasm y Editar con PCC, igual que siril-cli)"
