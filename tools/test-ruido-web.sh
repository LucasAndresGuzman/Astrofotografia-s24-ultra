#!/usr/bin/env bash
# Prueba G5: la reducción de ruido del motor wasm da lo mismo que siril-cli sobre la imagen de
# referencia de A4 (data/generated/ref/result.fit; si no está, la hace tools/run-reference.sh).
#   tools/test-ruido-web.sh   (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh)
# 1. tools/test-ruido-web.mjs: en Chromium, para cada preajuste (Suave, Media, Fuerte y Media
#    con más detalle) corre denoise, mide el ruido del fondo (bgnoise) y la FWHM de las
#    estrellas (findstar) y sube la imagen. También: el progreso llega a la página y cancelar a
#    mitad deja la imagen sin tocar. G5b: lo mismo desde la tarjeta Ruido de Editar (vista
#    previa, aplicar y cancelar los dos).
# 2. siril-cli corre los mismos comandos sobre la misma imagen, con los mismos hilos.
# 3. Se comparan el ruido y los píxeles, y se mira que no se pierda luz.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-ruido"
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

echo "== reducción de ruido con el motor wasm (imagen de referencia de A4)"
node "$ROOT/tools/test-ruido-web.mjs" "http://127.0.0.1:$PUERTO" "$D"

echo "== siril-cli con los mismos comandos"
cp "$D/ref.fit" "$O/cli/"
python3 -I - "$D/resultados-web.json" "$O/cli/ruido.ssf" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
with open(sys.argv[2], 'w') as f:
    # los mismos hilos que el motor wasm: NL-Bayes reparte la imagen en trozos según los hilos
    f.write('requires 1.4.0\nset32bits\nsetcpu 4\n')
    for nombre, caso in r['casos'].items():
        if 'comandos' in caso and nombre != 'editar':
            f.write('load ref\n' + ''.join(c + '\n' for c in caso['comandos']) + f'bgnoise\nsave cli-{nombre}\n')
    # G5b: lo que guardó Editar al aplicar, con los hilos que tenía el motor de la app
    e = r['casos']['editar']
    f.write(f"setcpu {e['hilos']}\nload ref\n" + ''.join(c + '\n' for c in e['comandos']) + 'save cli-editar\n')
PY
(cd "$O/cli" && "$CLI" -d . -s ruido.ssf > siril.log 2>&1) || { tail -20 "$O/cli/siril.log"; echo "FALLO siril-cli"; exit 1; }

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
    a = np.frombuffer(b, tipo, count=int(np.prod(forma)), offset=i).reshape(forma).astype(np.float64)
    if tarjetas['BITPIX'] == '16':
        a = (a + float(tarjetas.get('BZERO', 0))) / 65535
    return a, tarjetas['BITPIX']

fallos = 0
def ok(c, que, detalle=''):
    global fallos
    print(f"  {'OK  ' if c else 'FALLO'} {que}" + (f' ({detalle})' if detalle else ''))
    fallos += not c

web = json.load(open(os.path.join(d, 'resultados-web.json')))
log = open(os.path.join(cli, 'siril.log'), encoding='utf-8', errors='replace').read()
# bgnoise de siril-cli: tres canales por caso, en el orden de los casos
ruido_cli = [float(x) for x in re.findall(r'Background noise value \(channel: #\d\): [\d.]+ \(([\d.eE+-]+)\)', log)]
ref, _ = leer_fits(os.path.join(d, 'ref.fit'))
casos = [(n, c) for n, c in web['casos'].items() if 'comandos' in c and n != 'editar']
ok(len(ruido_cli) == 3 * len(casos), 'siril-cli midió el ruido de todos los casos', f'{len(ruido_cli) // 3} de {len(casos)}')
for k, (nombre, caso) in enumerate(casos):
    a, bits = leer_fits(os.path.join(d, f'web-{nombre}.fit'))
    b, _ = leer_fits(os.path.join(cli, f'cli-{nombre}.fit'))
    dif = np.abs(a - b)
    rc = ruido_cli[3 * k:3 * k + 3]
    rw = caso['ruido']
    drel = max(abs(x - y) / y for x, y in zip(rw, rc)) if len(rc) == 3 else 1
    ok(a.shape == b.shape and bits == '-32' and dif.max() < 2e-3 and dif.mean() < 2e-5 and drel < 0.01,
       f'{nombre}: igual que siril-cli',
       f"ruido wasm {np.mean(rw):.3e} / siril-cli {np.mean(rc):.3e}; píxeles: diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}")
    luz = a.mean(axis=(1, 2)) / ref.mean(axis=(1, 2))
    ok(np.isfinite(a).all() and a.min() >= 0 and np.all(np.abs(luz - 1) < 0.01), f'{nombre}: la misma luz y sin valores raros',
       'luz por canal ' + ' / '.join(f'{x:.4f}' for x in luz) + f'; valores de {a.min():.3f} a {a.max():.3f}')
a, _ = leer_fits(os.path.join(d, 'web-editar.fit'))
b, _ = leer_fits(os.path.join(cli, 'cli-editar.fit'))
dif = np.abs(a - b)
ok(a.shape == b.shape and dif.max() < 2e-3 and dif.mean() < 2e-5, 'Editar con ruido: editado.fit igual que siril-cli',
   f"{' → '.join(web['casos']['editar']['comandos'])} ({web['casos']['editar']['hilos']} hilos); diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}")
a, _ = leer_fits(os.path.join(d, 'web-cancelada.fit'))
ok(a.shape == ref.shape and np.abs(a - ref).max() < 1e-6, 'cancelada: la imagen queda como estaba',
   f"diferencia máxima {np.abs(a - ref).max():.1e}")
# contraprueba: la comparación distingue dos preajustes
x, _ = leer_fits(os.path.join(d, 'web-suave.fit'))
y, _ = leer_fits(os.path.join(cli, 'cli-fuerte.fit'))
ok(np.abs(x - y).max() > 1e-2, 'contraprueba: Suave (wasm) y Fuerte (siril-cli) se distinguen', f'diferencia máxima {np.abs(x - y).max():.3f}')
sys.exit(1 if fallos else 0)
PY
echo "G5 OK (reducción de ruido del motor wasm igual que siril-cli, en la imagen de referencia)"
