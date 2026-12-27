#!/usr/bin/env bash
# Prueba G4: la deconvolución del motor wasm da lo mismo que siril-cli sobre la imagen de
# referencia de A4 (data/generated/ref/result.fit; si no está, la hace tools/run-reference.sh).
#   tools/test-deconvolucion-web.sh   (necesita tools/build-siril-web.sh y tools/build-siril-linux.sh)
# 1. tools/test-deconvolucion-web.mjs: en Chromium, para cada caso (Richardson-Lucy, con
#    regularización, Split Bregman, Wiener y con una PSF gaussiana) hace la PSF y la
#    deconvolución, mide la FWHM de las estrellas (findstar) y sube la imagen. También: el
#    progreso llega a la página y cancelar a mitad deja la imagen sin tocar. G4b: lo mismo desde
#    la tarjeta Nitidez de Editar (vista previa, aplicar y cancelar los dos).
# 2. siril-cli corre los mismos comandos sobre la misma imagen.
# 3. Se comparan la FWHM y los píxeles, y se mira que no se pierda luz ni salgan valores raros.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/prueba-deconvolucion"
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

echo "== deconvolución con el motor wasm (imagen de referencia de A4)"
node "$ROOT/tools/test-deconvolucion-web.mjs" "http://127.0.0.1:$PUERTO" "$D"

echo "== siril-cli con los mismos comandos"
cp "$D/ref.fit" "$O/cli/"
python3 -I - "$D/resultados-web.json" "$O/cli/deconvolucion.ssf" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
with open(sys.argv[2], 'w') as f:
    f.write('requires 1.4.0\nset32bits\n')
    for nombre, caso in r['casos'].items():
        if 'comandos' in caso and nombre != 'editar':
            f.write('load ref\n' + ''.join(c + '\n' for c in caso['comandos']) + f'findstar\nsave cli-{nombre}\n')
    # G4b: lo que guardó Editar al aplicar
    f.write('load ref\n' + ''.join(c + '\n' for c in r['casos']['editar']['comandos']) + 'save cli-editar\n')
PY
(cd "$O/cli" && "$CLI" -d . -s deconvolucion.ssf > siril.log 2>&1) || { tail -20 "$O/cli/siril.log"; echo "FALLO siril-cli"; exit 1; }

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
# FWHM de siril-cli, en el orden de los casos
log = open(os.path.join(cli, 'siril.log'), encoding='utf-8', errors='replace').read()
fwhm_cli = [float(x) for x in re.findall(r'Found \d+ Gaussian profile stars[^\n]*\(FWHM ([\d.]+)\)', log)]
ref, _ = leer_fits(os.path.join(d, 'ref.fit'))
# La regularización de rl decide por wavelets con un umbral: un redondeo distinto de la FFT cambia
# unos pocos píxeles (siril-cli con 4 hilos y con 1 difiere consigo mismo en 42, hasta 7e-3; I4).
# Ahí se admite uno de cada 10.000; en lo demás, ninguno.
def iguales(a, b, comandos):
    d = np.abs(a - b)
    if any(c.startswith('rl ') and '-noreg' not in c for c in comandos):
        return d.max() < 5e-2 and (d > 1e-3).mean() < 1e-4 and d.mean() < 2e-5
    return d.max() < 2e-3 and d.mean() < 2e-5
casos = [(n, c) for n, c in web['casos'].items() if 'comandos' in c and n != 'editar']
ok(len(fwhm_cli) == len(casos), 'siril-cli midió la FWHM de todos los casos', f'{len(fwhm_cli)} de {len(casos)}')
for (nombre, caso), fc in zip(casos, fwhm_cli):
    a, bits = leer_fits(os.path.join(d, f'web-{nombre}.fit'))
    b, _ = leer_fits(os.path.join(cli, f'cli-{nombre}.fit'))
    dif = np.abs(a - b)
    luz = a.mean(axis=(1, 2)) / ref.mean(axis=(1, 2))
    # Siril no recorta: los picos de las estrellas pasan de 1 y SB y Wiener dejan algo de
    # «ringing» negativo junto a las estrellas saturadas (siril-cli igual)
    negativos = (a < 0).mean()
    sano = np.isfinite(a).all() and negativos < 0.01
    ok(a.shape == b.shape and bits == '-32' and iguales(a, b, caso['comandos']) and abs(caso['fwhm'] - fc) < 0.02,
       f'{nombre}: igual que siril-cli',
       f"FWHM wasm {caso['fwhm']:.3f} / siril-cli {fc:.3f} px; píxeles: diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}")
    ok(sano and np.all(np.abs(luz - 1) < 0.01), f'{nombre}: la misma luz y sin valores raros',
       'luz por canal ' + ' / '.join(f'{x:.4f}' for x in luz) + f'; valores de {a.min():.2f} a {a.max():.2f}, negativos {negativos * 100:.2f} %')
a, _ = leer_fits(os.path.join(d, 'web-editar.fit'))
b, _ = leer_fits(os.path.join(cli, 'cli-editar.fit'))
dif = np.abs(a - b)
ok(a.shape == b.shape and iguales(a, b, web['casos']['editar']['comandos']), 'Editar con nitidez: editado.fit igual que siril-cli',
   f"{' → '.join(web['casos']['editar']['comandos'])}; diferencia máxima {dif.max():.1e}, media {dif.mean():.1e}")
c = web['casos']['cancelada']
a, _ = leer_fits(os.path.join(d, 'web-cancelada.fit'))
ok(a.shape == ref.shape and np.abs(a - ref).max() < 1e-6, 'cancelada: la imagen queda como estaba',
   f"diferencia máxima {np.abs(a - ref).max():.1e}")
# contraprueba: la comparación distingue dos métodos
x, _ = leer_fits(os.path.join(d, 'web-rl.fit'))
y, _ = leer_fits(os.path.join(cli, 'cli-wiener.fit'))
ok(np.abs(x - y).max() > 1e-2, 'contraprueba: Richardson-Lucy (wasm) y Wiener (siril-cli) se distinguen', f'diferencia máxima {np.abs(x - y).max():.2f}')
sys.exit(1 if fallos else 0)
PY
echo "G4 OK (deconvolución del motor wasm igual que siril-cli, en la imagen de referencia)"
