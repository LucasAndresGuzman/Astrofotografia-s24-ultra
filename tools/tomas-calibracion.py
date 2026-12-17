#!/usr/bin/env python3
# tomas-calibracion.py — juego sintético de tomas con calibración (E6), en la estructura de un
# proyecto: lights/, darks/, flats/, biases/ con FITS de 16 bits.
#
# El sensor tiene offset (1000 ADU) con ruido de lectura, corriente oscura con píxeles
# calientes, respuesta por píxel (±2 %) y un viñeteo fuerte (a las esquinas llega solo el
# 40 % de la luz). Las luces son un campo de estrellas con fondo de cielo y un pequeño desplazamiento
# entre tomas (como el «dithering»). Con --color, el sensor es Bayer RGGB (BAYERPAT).
#
#   generar CARPETA --luces N --oscuras N --planas N --bias N [--color] [--semilla S] [--tamano AxH]
#   medir RESULTADO.fit  → JSON con tamaño, canales y el viñeteo que queda (gradiente)
import argparse, json, os, sys
import numpy as np

W, H = 240, 160
OFFSET = 1000


def escribir_fits(ruta, img, tarjetas=()):
    """FITS de 16 bits sin signo (BZERO 32768), fila 0 abajo como Siril."""
    h, w = img.shape
    cab = [f"{'SIMPLE':8}= {'T':>20}", f"{'BITPIX':8}= {16:>20}", f"{'NAXIS':8}= {2:>20}",
           f"{'NAXIS1':8}= {w:>20}", f"{'NAXIS2':8}= {h:>20}",
           f"{'BZERO':8}= {32768:>20}", f"{'BSCALE':8}= {1:>20}"]
    cab += [f"{k:8}= {v}" for k, v in tarjetas] + ['END']
    txt = ''.join(c.ljust(80) for c in cab)
    txt = txt.ljust(-(-len(txt) // 2880) * 2880)
    datos = (np.clip(np.rint(img), 0, 65535).astype(np.int32) - 32768).astype('>i2').tobytes()
    datos += b'\0' * (-len(datos) % 2880)
    with open(ruta, 'wb') as f:
        f.write(txt.encode('ascii') + datos)


def leer_fits(ruta):
    with open(ruta, 'rb') as f:
        crudo = f.read()
    cab, pos = {}, 0
    while True:
        bloque = crudo[pos:pos + 2880].decode('ascii')
        pos += 2880
        fin = False
        for i in range(0, 2880, 80):
            c = bloque[i:i + 80]
            if c.startswith('END'):
                fin = True
                break
            if c[8:10] == '= ':
                cab[c[:8].strip()] = c[10:].split('/')[0].strip().strip("'").strip()
        if fin:
            break
    bitpix, ejes = int(cab['BITPIX']), [int(cab[f'NAXIS{i + 1}']) for i in range(int(cab['NAXIS']))]
    tipo = {16: '>i2', -32: '>f4', 32: '>i4', 8: 'u1'}[bitpix]
    a = np.frombuffer(crudo, dtype=tipo, count=int(np.prod(ejes)), offset=pos).astype(np.float64)
    a = a * float(cab.get('BSCALE', 1)) + float(cab.get('BZERO', 0))
    return a.reshape(ejes[::-1]), cab


def generar(carpeta, n_luces, n_oscuras, n_planas, n_bias, color, semilla, W=W, H=H):
    rng = np.random.default_rng(semilla)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    r2 = ((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2
    vineteo = 1 - 0.3 * r2                      # esquinas (r²=2) al 40 %
    prnu = 1 + 0.02 * rng.standard_normal((H, W))
    oscura = 40 + 5 * rng.standard_normal((H, W)).clip(-3, 3)
    calientes = rng.choice(W * H, 30, replace=False)
    oscura.flat[calientes] = 12000
    canal = np.ones((H, W))
    tarjetas = []
    if color:                                   # RGGB: respuesta distinta por color
        canal[0::2, 0::2], canal[1::2, 1::2] = 0.55, 0.8
        tarjetas = [('BAYERPAT', "'RGGB'"), ('XBAYROFF', f'{0:>20}'), ('YBAYROFF', f'{0:>20}')]
    ganancia = vineteo * prnu * canal
    estrellas = [(rng.uniform(10, W - 10), rng.uniform(10, H - 10), rng.uniform(800, 20000)) for _ in range(round(70 * W * H / (240 * 160)))]

    def ruido(img):
        return img + rng.normal(0, 1, img.shape) * np.sqrt(np.maximum(img - OFFSET, 0) + 64)

    for sub in ('lights', 'darks', 'flats', 'biases'):
        os.makedirs(os.path.join(carpeta, sub), exist_ok=True)
    for i in range(n_bias):
        escribir_fits(f'{carpeta}/biases/bias_{i + 1:03d}.fit', ruido(np.full((H, W), OFFSET)), tarjetas)
    for i in range(n_oscuras):
        escribir_fits(f'{carpeta}/darks/dark_{i + 1:03d}.fit', ruido(OFFSET + oscura), tarjetas)
    for i in range(n_planas):
        escribir_fits(f'{carpeta}/flats/flat_{i + 1:03d}.fit', ruido(OFFSET + 30000 * ganancia), tarjetas)
    for i in range(n_luces):
        dx, dy = rng.uniform(-4, 4, 2)
        cielo = np.full((H, W), 700.0)
        for x, y, b in estrellas:
            cielo += b * np.exp(-((xx - x - dx) ** 2 + (yy - y - dy) ** 2) / (2 * 1.3 ** 2))
        escribir_fits(f'{carpeta}/lights/light_{i + 1:03d}.fit', ruido(OFFSET + oscura + cielo * ganancia), tarjetas)


def medir(ruta):
    """Viñeteo que queda en el resultado: (fondo del centro − fondo de las esquinas) dividido
    por (percentil 99,9 − fondo del centro). No depende de la escala ni del cero de la imagen
    (el apilado la normaliza a [0, 1]). Calibrada con planas: ~0; sin calibrar: >0,05."""
    a, cab = leer_fits(ruta)
    img = a.mean(axis=0) if a.ndim == 3 else a  # color: media de los canales
    h, w = img.shape
    b, m = 24, 8                                # zonas de 24 px, lejos del borde del alineado
    centro = float(np.median(img[h // 2 - b:h // 2 + b, w // 2 - b:w // 2 + b]))  # la mediana no ve las estrellas
    esquinas = float(np.mean([np.median(z) for z in (
        img[m:m + b, m:m + b], img[m:m + b, w - m - b:w - m],
        img[h - m - b:h - m, m:m + b], img[h - m - b:h - m, w - m - b:w - m])]))
    senal = float(np.percentile(img, 99.9)) - centro
    return {'ancho': w, 'alto': h, 'canales': int(a.shape[0]) if a.ndim == 3 else 1,
            'bitpix': int(cab['BITPIX']), 'gradiente': round((centro - esquinas) / senal, 4)}


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    s = p.add_subparsers(dest='orden', required=True)
    g = s.add_parser('generar')
    g.add_argument('carpeta')
    for k in ('luces', 'oscuras', 'planas', 'bias'):
        g.add_argument(f'--{k}', type=int, default=0)
    g.add_argument('--color', action='store_true')
    g.add_argument('--semilla', type=int, default=6)
    g.add_argument('--tamano', default=f'{W}x{H}', help='ancho x alto (más grande para probar la reducción, E13)')
    m = s.add_parser('medir')
    m.add_argument('resultado')
    a = p.parse_args()
    if a.orden == 'generar':
        ancho, alto = (int(x) for x in a.tamano.lower().split('x'))
        generar(a.carpeta, a.luces, a.oscuras, a.planas, a.bias, a.color, a.semilla, ancho, alto)
    else:
        json.dump(medir(a.resultado), sys.stdout)
        print()
