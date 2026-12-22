#!/usr/bin/env bash
# Prueba G6: la pila de deshacer de Siril (parche 0016: history, undo, redo) en el motor wasm y
# en siril-cli, sobre la imagen de referencia de A4 (data/generated/ref/result.fit; si no está,
# la hace tools/run-reference.sh).
#   tools/test-historial-web.sh   (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh)
# 1. tools/test-historial-web.mjs: en Chromium, cinco pasos de edición guardando la imagen tras
#    cada uno; deshacer 5, rehacer 5, deshacer 2, rehacer 1, y los errores (apagado por
#    defecto, más pasos de los que hay, cargar otra imagen vacía la pila).
# 2. siril-cli corre el mismo guion (sin los errores esperados).
# 3. Deshacer N pasos tiene que dar la imagen de antes bit a bit, en los dos; y los pasos, lo
#    mismo en el motor wasm que en siril-cli.
# 4. G6b: en Editar, cinco cambios y cinco «Deshacer» dan la misma vista previa y el mismo
#    editado.fit, bit a bit (y cinco «Rehacer», los de los cambios).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-historial"
D="$O/datos"
CLI="$ROOT/build/siril-linux/src/siril-cli"
REF="$ROOT/data/generated/ref/result.fit"
[[ -f $ROOT/build/siril-web/siril-motor.wasm ]] || { echo "falta el motor: tools/build-siril-web.sh" >&2; exit 1; }
[[ -x $CLI ]] || { echo "falta siril-cli: tools/build-siril-linux.sh" >&2; exit 1; }
[[ -f $REF ]] || "$ROOT/tools/run-reference.sh" > /dev/null
rm -rf "$O"; mkdir -p "$D" "$O/cli"
cp "$REF" "$D/ref.fit"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" --subidas "$D" /app/="$ROOT/web/app" \
  /motor/="$ROOT/web/motor:$ROOT/build/siril-web" /datos/="$D" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

echo "== deshacer con el motor wasm (imagen de referencia de A4)"
node "$ROOT/tools/test-historial-web.mjs" "http://127.0.0.1:$PUERTO" "$D"

echo "== siril-cli con el mismo guion"
cp "$D/ref.fit" "$O/cli/"
python3 -I - "$D/resultados-web.json" "$O/cli/historial.ssf" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
with open(sys.argv[2], 'w') as f:
    f.write('requires 1.4.0\nset32bits\nsetcpu 4\n' + ''.join(l + '\n' for l in r['guion']))
PY
(cd "$O/cli" && "$CLI" -d . -s historial.ssf > siril.log 2>&1) || { tail -20 "$O/cli/siril.log"; echo "FALLO siril-cli"; exit 1; }

echo "== comparación"
python3 -I - "$D" "$O/cli" <<'PY'
import json, os, re, sys
import numpy as np
d, cli = sys.argv[1], sys.argv[2]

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
    tipo = {'-32': '>f4', '16': '>i2'}[tarjetas['BITPIX']]
    return np.frombuffer(b, tipo, count=int(np.prod(forma)), offset=i).reshape(forma)

fallos = 0
def ok(c, que, detalle=''):
    global fallos
    print(f"  {'OK  ' if c else 'FALLO'} {que}" + (f' ({detalle})' if detalle else ''))
    fallos += not c

web = json.load(open(os.path.join(d, 'resultados-web.json')))
w = lambda n: leer_fits(os.path.join(d, f'web-{n}.fit'))
c = lambda n: leer_fits(os.path.join(cli, f'{n}.fit'))
igual = lambda a, b: a.shape == b.shape and np.array_equal(a, b)
# cada paso cambia la imagen, y el motor wasm hace lo mismo que siril-cli
for k, paso in enumerate(web['pasos'], 1):
    a, b, antes = w(f'h{k}'), c(f'h{k}'), w(f'h{k - 1}')
    dif = np.abs(a.astype(np.float64) - b)
    ok(a.shape == b.shape and dif.max() < 2e-3 and dif.mean() < 2e-5 and not igual(a, antes),
       f'paso {k}: {paso}', f'wasm frente a siril-cli: diferencia máxima {dif.max():.1e}; cambia la imagen')
# deshacer y rehacer: la imagen exacta, en los dos
for nombre, f in (('motor wasm', w), ('siril-cli', c)):
    for x, y, que in (('d5', 'h0', 'deshacer 5 pasos restaura la imagen exacta de antes'),
                      ('r5', 'h5', 'rehacer 5 pasos vuelve a la imagen editada exacta'),
                      ('d2', 'h3', 'deshacer 2: la imagen después del paso 3'),
                      ('r1', 'h4', 'rehacer 1: la imagen después del paso 4')):
        a, b = f(x), f(y)
        ok(igual(a, b), f'{nombre}: {que}', 'bit a bit' if igual(a, b) else f'diferencia máxima {np.abs(a.astype(np.float64) - b).max():.1e}')
a = w('x6')
ok(igual(a, w('h4')), 'motor wasm: deshacer más pasos de los que hay no toca la imagen')
ok(igual(w('h0'), c('h0')), 'la imagen de partida es la misma en los dos')
# las descripciones de los pasos, iguales (con el formato, «50%» dejaba vacía la de satu en wasm)
log = open(os.path.join(cli, 'siril.log'), encoding='utf-8', errors='replace').read()
hist_cli = re.findall(r'^log: Undo \d+: (.*)$', log, re.M)[:5]
ok([x.strip() for x in hist_cli] == web['historia'], 'el historial dice lo mismo en el motor wasm y en siril-cli', ' · '.join(web['historia']))
# G6b: Editar, cinco cambios y cinco «Deshacer»: el mismo editado.fit (los píxeles bit a bit;
# la cabecera lleva la fecha de guardado)
e0, e5, d5, r5 = w('editar-0'), w('editar-5'), w('editar-deshecho'), w('editar-rehecho')
ok(not igual(e0, e5), 'Editar: los cinco cambios cambian editado.fit')
ok(igual(d5, e0), 'Editar: cinco «Deshacer» dan el mismo editado.fit, bit a bit')
ok(igual(r5, e5), 'Editar: cinco «Rehacer» dan el editado.fit con los cambios, bit a bit',
   '' if igual(r5, e5) else f'diferencia máxima {np.abs(r5.astype(np.float64) - e5).max():.1e}')
# contraprueba: la comparación ve un paso
ok(not igual(w('h1'), w('h0')), 'contraprueba: con un paso de diferencia las imágenes se distinguen')
print('  ·    tiempos (wasm): ' + ', '.join(f'{k} {v} ms' for k, v in web['ms'].items()))
sys.exit(1 if fallos else 0)
PY
echo "G6 OK (deshacer 5 pasos restaura la imagen exacta, en el motor wasm y en siril-cli; y en Editar)"
