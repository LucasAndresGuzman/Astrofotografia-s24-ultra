#!/usr/bin/env python3
# tomas-grandes.py — tomas de luz sintéticas del tamaño de una cámara real (E14), para probar
# la memoria: N FITS de 16 bits (mono) con cielo, gradiente, ruido y un campo de estrellas que
# se desplaza unos píxeles entre tomas, en CARPETA/lights/.
#
#   tomas-grandes.py CARPETA [--luces 60] [--tamano 4000x3000] [--semilla 14]
#
# Rápido aunque sean 12 MP: cada estrella se dibuja en un recuadro de 15×15 píxeles (no en la
# imagen entera, como tomas-calibracion.py) y el ruido se genera una vez por toma.
import argparse, os
import numpy as np

R = 7                      # radio del recuadro de cada estrella
SIGMA = 1.4                # perfil gaussiano (FWHM ≈ 3,3 px)


def escribir_fits(ruta, img):
    """FITS de 16 bits sin signo (BZERO 32768), fila 0 abajo como Siril."""
    h, w = img.shape
    cab = [f"{'SIMPLE':8}= {'T':>20}", f"{'BITPIX':8}= {16:>20}", f"{'NAXIS':8}= {2:>20}",
           f"{'NAXIS1':8}= {w:>20}", f"{'NAXIS2':8}= {h:>20}",
           f"{'BZERO':8}= {32768:>20}", f"{'BSCALE':8}= {1:>20}", 'END']
    txt = ''.join(c.ljust(80) for c in cab)
    txt = txt.ljust(-(-len(txt) // 2880) * 2880)
    datos = (np.clip(np.rint(img), 0, 65535).astype(np.int32) - 32768).astype('>i2').tobytes()
    with open(ruta, 'wb') as f:
        f.write(txt.encode('ascii') + datos + b'\0' * (-len(datos) % 2880))


def generar(carpeta, n, w, h, semilla):
    rng = np.random.default_rng(semilla)
    os.makedirs(os.path.join(carpeta, 'lights'), exist_ok=True)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    fondo = 1200 + 300 * (xx / w) + 150 * (yy / h)            # cielo con gradiente
    n_estrellas = max(50, w * h // 20000)                       # 600 en 12 MP
    ex = rng.uniform(R + 20, w - R - 20, n_estrellas)
    ey = rng.uniform(R + 20, h - R - 20, n_estrellas)
    eb = rng.uniform(1500, 40000, n_estrellas)
    oy, ox = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
    for i in range(n):
        dx, dy = rng.uniform(-6, 6, 2)
        img = fondo.copy()
        for x, y, b in zip(ex + dx, ey + dy, eb):
            cx, cy = int(round(x)), int(round(y))
            fx, fy = x - cx, y - cy
            img[cy - R:cy + R + 1, cx - R:cx + R + 1] += b * np.exp(-((ox - fx) ** 2 + (oy - fy) ** 2) / (2 * SIGMA ** 2))
        img += rng.standard_normal((h, w), dtype=np.float32) * np.sqrt(img)
        escribir_fits(os.path.join(carpeta, 'lights', f'luz_{i + 1:03d}.fit'), img)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('carpeta')
    p.add_argument('--luces', type=int, default=60)
    p.add_argument('--tamano', default='4000x3000')
    p.add_argument('--semilla', type=int, default=14)
    a = p.parse_args()
    w, h = (int(x) for x in a.tamano.lower().split('x'))
    generar(a.carpeta, a.luces, w, h, a.semilla)
