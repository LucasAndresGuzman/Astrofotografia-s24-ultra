#!/usr/bin/env python3
# tomas-movil.py — fotos sintéticas «de móvil» para la prueba integral de la beta (E16).
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Lo que saca un Galaxy apuntando al cielo con trípode y sin seguimiento:
#   jpeg/  N tomas JPEG en color (sRGB, 8 bits, calidad 92), con el nombre de la cámara
#          (20261218_013012.jpg…); cielo anaranjado con gradiente (contaminación lumínica),
#          estrellas de colores, ruido, y el campo que deriva y gira un poco entre tomas.
#   dng/   N tomas DNG (Bayer RGGB, 14 bits en 16, sin comprimir: el modo Pro / Expert RAW)
#          con el mismo cielo, y 3 oscuras DNG (solo ruido y señal térmica).
#
#   tomas-movil.py CARPETA [--jpeg 8 --tamano-jpeg 4000x3000] [--dng 6 --tamano-dng 2000x1500]
#
# El DNG lo escribe make-dng.py (el de las pruebas de LibRaw), con el tamaño de aquí.
import argparse, importlib.util, os
import numpy as np
from PIL import Image

R = 8                      # radio del recuadro de cada estrella
SIGMA = 1.6                # perfil gaussiano (FWHM ≈ 3,8 px)


def cielo(rng, w, h, n_estrellas):
    """Estrellas (x, y, brillo, color RGB) y el fondo RGB con gradiente, en unidades de 0…1."""
    ex = rng.uniform(R + 40, w - R - 40, n_estrellas)
    ey = rng.uniform(R + 40, h - R - 40, n_estrellas)
    eb = rng.uniform(0.04, 0.9, n_estrellas) ** 2        # muchas débiles, pocas brillantes
    # temperatura de color: de rojizas a azuladas
    t = rng.uniform(0, 1, n_estrellas)
    color = np.stack([1.0 - 0.35 * t, 0.85 + 0.1 * np.sin(np.pi * t), 0.6 + 0.4 * t], axis=1)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # contaminación lumínica: más naranja y más brillante hacia abajo (el horizonte)
    g = 0.06 + 0.10 * (yy / h) + 0.02 * (xx / w)
    fondo = np.stack([g * 1.25, g * 0.95, g * 0.6], axis=2)
    return ex, ey, eb, color, fondo


def toma(rng, w, h, estrellas, fondo, dx, dy, giro, ruido):
    """Una toma RGB (0…1) con el campo desplazado (dx, dy) y girado `giro` grados."""
    ex, ey, eb, color = estrellas
    c, s = np.cos(np.radians(giro)), np.sin(np.radians(giro))
    cx0, cy0 = w / 2, h / 2
    x = cx0 + c * (ex - cx0) - s * (ey - cy0) + dx
    y = cy0 + s * (ex - cx0) + c * (ey - cy0) + dy
    img = fondo.copy()
    oy, ox = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
    for xi, yi, b, col in zip(x, y, eb, color):
        px, py = int(round(xi)), int(round(yi))
        if not (R <= px < w - R and R <= py < h - R):
            continue
        perfil = b * np.exp(-((ox - (xi - px)) ** 2 + (oy - (yi - py)) ** 2) / (2 * SIGMA ** 2))
        img[py - R:py + R + 1, px - R:px + R + 1] += perfil[:, :, None] * col
    img += rng.standard_normal(img.shape, dtype=np.float32) * ruido * np.sqrt(np.maximum(img, 0.002))
    return np.clip(img, 0, 1)


def nombre_galaxy(i):
    s = 12 + 20 * i                                   # una toma cada 20 s
    return f'20261218_01{s // 60:02d}{s % 60:02d}'


def generar_jpeg(carpeta, n, w, h, rng):
    os.makedirs(carpeta, exist_ok=True)
    ex, ey, eb, color, fondo = cielo(rng, w, h, max(80, w * h // 25000))
    for i in range(n):
        # sin seguimiento: el cielo deriva y gira un poco entre tomas
        img = toma(rng, w, h, (ex, ey, eb, color), fondo, 3.0 * i, -1.5 * i, 0.04 * i, 0.08)
        srgb = np.where(img <= 0.0031308, 12.92 * img, 1.055 * img ** (1 / 2.4) - 0.055)
        Image.fromarray(np.rint(srgb * 255).astype(np.uint8), 'RGB').save(
            os.path.join(carpeta, nombre_galaxy(i) + '.jpg'), quality=92)


def cargar_make_dng():
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'make-dng.py')
    spec = importlib.util.spec_from_file_location('make_dng', ruta)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def generar_dng(carpeta, n, w, h, rng):
    os.makedirs(carpeta, exist_ok=True)
    dng = cargar_make_dng()
    dng.W, dng.H = w, h
    negro, blanco = dng.BLACK, dng.WHITE
    ex, ey, eb, color, fondo = cielo(rng, w, h, max(60, w * h // 25000))
    termico = rng.uniform(0, 1, (h, w)) ** 30 * 0.05      # píxeles calientes (iguales en todas)

    def bayer(img):
        """RGB lineal → mosaico RGGB de 14 bits sobre el nivel de negro."""
        m = np.empty((h, w), np.float32)
        m[0::2, 0::2] = img[0::2, 0::2, 0]
        m[0::2, 1::2] = img[0::2, 1::2, 1]
        m[1::2, 0::2] = img[1::2, 0::2, 1]
        m[1::2, 1::2] = img[1::2, 1::2, 2]
        return np.clip(np.rint(negro + (m + termico) * (blanco - negro) * 0.5), 0, blanco).astype('<u2')

    for i in range(n):
        img = toma(rng, w, h, (ex, ey, eb, color), fondo * 0.4, 2.0 * i, 1.0 * i, 0.03 * i, 0.05)
        with open(os.path.join(carpeta, f'{nombre_galaxy(i)}.dng'), 'wb') as f:
            f.write(dng.tiff(bayer(img)))
    os.makedirs(os.path.join(carpeta, 'oscuras'), exist_ok=True)
    for i in range(3):
        osc = rng.standard_normal((h, w, 3), dtype=np.float32) * 0.003 + 0.002
        with open(os.path.join(carpeta, 'oscuras', f'dark_{i + 1:02d}.dng'), 'wb') as f:
            f.write(dng.tiff(bayer(np.clip(osc, 0, 1))))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('carpeta')
    p.add_argument('--jpeg', type=int, default=8)
    p.add_argument('--tamano-jpeg', default='4000x3000')
    p.add_argument('--dng', type=int, default=6)
    p.add_argument('--tamano-dng', default='2000x1500')
    p.add_argument('--semilla', type=int, default=16)
    a = p.parse_args()
    rng = np.random.default_rng(a.semilla)
    if a.jpeg:
        w, h = map(int, a.tamano_jpeg.split('x'))
        generar_jpeg(os.path.join(a.carpeta, 'jpeg'), a.jpeg, w, h, rng)
    if a.dng:
        w, h = map(int, a.tamano_dng.split('x'))
        generar_dng(os.path.join(a.carpeta, 'dng'), a.dng, w, h, rng)


if __name__ == '__main__':
    main()
