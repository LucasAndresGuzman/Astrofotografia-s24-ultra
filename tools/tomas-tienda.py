#!/usr/bin/env python3
# tomas-tienda.py — las fotos que se ven en las capturas de la ficha de tienda (I3).
# SPDX-License-Identifier: GPL-3.0-or-later
#
# No hay fotos propias que se puedan publicar, así que son simuladas: Orión, con las estrellas de
# verdad (posición, brillo y color del catálogo Tycho-2) como las vería el tele 3× de un Galaxy
# S24 Ultra en vertical desde un sitio oscuro. Sin nebulosas ni adornos que no salgan del catálogo.
# Entre tomas el cielo deriva y gira un poco, y cada una lleva su ruido y su EXIF (cámara y focal).
#   tomas-tienda.py ESTRELLAS.csv CARPETA [--tomas 12]
import argparse
import importlib.util
import pathlib

import numpy as np
from PIL import Image

spec = importlib.util.spec_from_file_location('cielo', pathlib.Path(__file__).with_name('cielo-real.py'))
cielo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cielo)

ANCHO, ALTO, FOCAL35 = 1500, 2000, 67
CENTRO, GIRO = (83.6, -1.0), 0.0
ESCALA = 206.264806 * 43.2666 * 1000 / np.hypot(ANCHO, ALTO) / FOCAL35   # ″/px, como astrometria.js


def main():
    p = argparse.ArgumentParser()
    p.add_argument('estrellas')
    p.add_argument('carpeta')
    p.add_argument('--tomas', type=int, default=12)
    a = p.parse_args()
    salida = pathlib.Path(a.carpeta)
    salida.mkdir(parents=True, exist_ok=True)
    f = np.genfromtxt(a.estrellas, delimiter=',', names=True)
    bv = np.where(np.isfinite(f['bmag']), np.clip(f['bmag'] - f['mag'], -0.3, 2.0), 0.65)
    color = np.array([cielo.color_estrella(b) for b in bv])
    # el ojo y la cámara ven los colores de las estrellas más vivos que un cuerpo negro
    color = np.clip(color ** 1.6, 0, 1)
    flujo = 0.05 * 10 ** (-0.4 * (f['mag'] - 7.5))
    xi, eta, _ = cielo.proyectar(f['ra'], f['dec'], *CENTRO)
    rng = np.random.default_rng(7)
    yy, xx = np.mgrid[0:ALTO, 0:ANCHO].astype(np.float32)
    # cielo oscuro, algo más claro y cálido hacia el horizonte (abajo)
    g = (0.012 + 0.016 * (yy / ALTO) ** 2)[..., None] * np.array([1.0, 0.92, 0.95], np.float32)
    for k in range(a.tomas):
        giro = np.radians(GIRO + 0.03 * k)
        u, v = -xi * 3600 / ESCALA, -eta * 3600 / ESCALA      # norte arriba, este a la izquierda
        x = ANCHO / 2 + u * np.cos(giro) - v * np.sin(giro) + 1.7 * k + rng.uniform(-.4, .4)
        y = ALTO / 2 + u * np.sin(giro) + v * np.cos(giro) + 0.9 * k + rng.uniform(-.4, .4)
        img = g.copy()
        for xc, yc, fl, c in zip(x, y, flujo, color):
            r = 40 if fl > 3 else 16 if fl > 0.5 else 6
            if not (r < xc < ANCHO - r - 1 and r < yc < ALTO - r - 1):
                continue
            X, Y = int(xc), int(yc)
            sl = np.s_[Y - r:Y + r + 1, X - r:X + r + 1]
            d2 = (xx[sl] - xc) ** 2 + (yy[sl] - yc) ** 2
            # Moffat (β = 3): un núcleo con alas, que en las brillantes forman el halo (como en una
            # foto larga, cuanto más brillante más grande)
            img[sl] += (fl / (1 + d2 / (3.4 + 3 * np.sqrt(fl))) ** 3)[..., None] * c
        img += rng.standard_normal(img.shape, np.float32) * 0.09 * np.sqrt(np.maximum(img, 0.002)) * 0.35
        rgb = (np.clip(img, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
        e = Image.Exif()
        s = 12 + 9 * k
        e[0x010F], e[0x0110], e[0x0132] = 'samsung', 'SM-S928B', f'2026:12:18 01:{s // 60:02d}:{s % 60:02d}'
        e.get_ifd(0x8769)[0xA405] = FOCAL35
        Image.fromarray(rgb).save(salida / f'20261218_01{s // 60:02d}{s % 60:02d}.jpg', quality=95, exif=e)
    print(f'{a.tomas} tomas de {ANCHO}×{ALTO}, {ESCALA:.1f}″/px, en {salida}')


if __name__ == '__main__':
    main()
