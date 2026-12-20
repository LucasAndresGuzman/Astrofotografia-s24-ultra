#!/usr/bin/env python3
"""Fotos sintéticas de un cielo de verdad, para probar la astrometría (G2).

Pinta las estrellas de una lista (CSV con ra, dec y mag; por ejemplo la salida de
«conesearch -out=» de Siril con los catálogos de G1) como las vería una cámara de móvil: con
proyección gnómica y el centro, la escala y el giro que se pidan, un poco de distorsión
radial, cielo con gradiente y ruido. Deja la imagen sin astrometría (FITS de 32 bits, o
JPEG en color como el de un móvil) y la verdad en un JSON: centro, escala y giro.

    tools/cielo-real.py ESTRELLAS.csv SALIDA.fit --centro 83.0,-1.5 --escala 32.2 \\
        --giro 12 --tamano 2000x1500 [--k1 2e-9] [--semilla 2] [--jpeg SALIDA.jpg]

También puede escribir la imagen vacía con WCS que hace falta para pedir a Siril las estrellas
del campo:   tools/cielo-real.py --campo SALIDA.fit --centro … --escala … --tamano …

Con --color R,G,B (G3) la foto sale en color (FITS de tres planos): cada estrella con el color
de su índice B−V según el mismo modelo que usa Siril para la corrección fotométrica (cuerpo
negro, en sRGB lineal) y toda la imagen, fondo incluido, multiplicada por esas ganancias, como
el tinte que deja el balance de blancos del móvil. La corrección (pcc) tiene que deshacerlo:
sus factores, normalizados, tienen que salir 1/R, 1/G y 1/B.
"""
import argparse
import json
import math
import sys

import numpy as np


def cabecera(tarjetas):
    t = ''.join(f'{k:<8}= {v:>20}'.ljust(80) for k, v in tarjetas) + 'END'.ljust(80)
    return t.ljust(-(-len(t) // 2880) * 2880).encode('ascii')


def escribir_fits(ruta, datos, extra=()):
    """FITS de 32 bits en coma flotante (BITPIX -32), mono (alto, ancho) o color (3, alto, ancho)."""
    tarjetas = [('SIMPLE', 'T'), ('BITPIX', -32), ('NAXIS', datos.ndim)]
    for i, n in enumerate(reversed(datos.shape)):
        tarjetas.append((f'NAXIS{i + 1}', n))
    tarjetas += list(extra)
    cuerpo = datos.astype('>f4').tobytes()
    with open(ruta, 'wb') as f:
        f.write(cabecera(tarjetas) + cuerpo + bytes(-len(cuerpo) % 2880))


def wcs_tarjetas(ra, dec, escala, giro, w, h):
    s = escala / 3600
    c, n = math.cos(math.radians(giro)), math.sin(math.radians(giro))
    return [('CTYPE1', "'RA---TAN'"), ('CTYPE2', "'DEC--TAN'"), ('CRVAL1', ra), ('CRVAL2', dec),
            ('CRPIX1', (w + 1) / 2), ('CRPIX2', (h + 1) / 2),
            ('CD1_1', -s * c), ('CD1_2', s * n), ('CD2_1', s * n), ('CD2_2', s * c),
            ('EQUINOX', 2000.0), ('RADESYS', "'ICRS'")]


def proyectar(ra, dec, ra0, dec0):
    """Coordenadas estándar (ξ, η) en grados de la proyección gnómica centrada en (ra0, dec0)."""
    a, d = np.radians(ra - ra0), np.radians(dec)
    d0 = math.radians(dec0)
    den = np.sin(d) * math.sin(d0) + np.cos(d) * math.cos(d0) * np.cos(a)
    xi = np.cos(d) * np.sin(a) / den
    eta = (np.sin(d) * math.cos(d0) - np.cos(d) * math.sin(d0) * np.cos(a)) / den
    return np.degrees(xi), np.degrees(eta), den > 0


def color_estrella(bv):
    """Color RGB (lineal, sRGB, el máximo a 1) de una estrella de índice B−V, con el mismo modelo
    que la corrección fotométrica de Siril (photometric_cc.c): temperatura de cuerpo negro por la
    fórmula de Ballesteros, su cromaticidad (x, y) por las curvas de Kim y de XYZ a sRGB lineal."""
    bv = min(max(bv, -0.4), 2.0)
    t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))
    if t < 4000:
        x = -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910
    else:
        x = -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390
    if t < 2222:
        y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    elif t < 4000:
        y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
    else:
        y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483
    xyz = np.array([x / y, 1.0, (1 - x - y) / y])
    m = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])
    rgb = np.clip(m @ xyz, 0, None)
    return rgb / rgb.max()


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('estrellas', nargs='?')
    p.add_argument('salida')
    p.add_argument('--campo', action='store_true', help='solo la imagen vacía con WCS')
    p.add_argument('--centro', required=True)
    p.add_argument('--escala', type=float, required=True, help='segundos de arco por píxel')
    p.add_argument('--giro', type=float, default=0.0, help='grados, del norte hacia el este')
    p.add_argument('--tamano', default='2000x1500')
    p.add_argument('--k1', type=float, default=0.0, help='distorsión radial (por píxel²)')
    p.add_argument('--semilla', type=int, default=2)
    p.add_argument('--jpeg', help='además, JPEG en color como el de un móvil')
    p.add_argument('--verdad', help='JSON con la verdad (por defecto SALIDA.json)')
    p.add_argument('--color', help='R,G,B: foto en color con ese tinte (ganancias de cada canal)')
    a = p.parse_args()
    ra0, dec0 = (float(x) for x in a.centro.split(','))
    w, h = (int(x) for x in a.tamano.split('x'))

    if a.campo:
        escribir_fits(a.salida, np.zeros((h, w), np.float32), wcs_tarjetas(ra0, dec0, a.escala, a.giro, w, h))
        return

    filas = np.genfromtxt(a.estrellas, delimiter=',', names=True)
    xi, eta, delante = proyectar(filas['ra'], filas['dec'], ra0, dec0)
    # del cielo a la imagen: x crece hacia el oeste (RA baja), y hacia el norte; con el giro
    c, s = math.cos(math.radians(a.giro)), math.sin(math.radians(a.giro))
    u = (-xi * c + eta * s) * 3600 / a.escala
    v = (xi * s + eta * c) * 3600 / a.escala
    # distorsión radial de barril, como la que deja el objetivo
    r2 = u * u + v * v
    u, v = u * (1 + a.k1 * r2), v * (1 + a.k1 * r2)
    x, y = (w - 1) / 2 + u, (h - 1) / 2 + v
    dentro = delante & (x > 3) & (x < w - 4) & (y > 3) & (y < h - 4)
    x, y, mag = x[dentro], y[dentro], filas['mag'][dentro]
    if a.color:
        ganancia = np.array([float(g) for g in a.color.split(',')], np.float32)
        bv = filas['bmag'][dentro] - mag if 'bmag' in filas.dtype.names else np.full(mag.shape, 0.65)
        bv = np.where(np.isfinite(bv), np.clip(bv, -0.3, 2.0), 0.65)
        colores = np.array([color_estrella(b) for b in bv], np.float32)

    r = np.random.default_rng(a.semilla)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # cielo de ciudad: fondo con gradiente
    img = (0.06 + 0.04 * (yy / h) + 0.015 * (xx / w)).astype(np.float32)
    if a.color:
        img = np.stack([img, img, img])
    sigma = 1.3
    # pico de una estrella de magnitud 9: unas 5 veces el ruido (lo que se ve en un apilado de
    # móvil); las brillantes se saturan
    flujo = 0.02 * 10 ** (-0.4 * (mag - 9.0))
    for i, (xc, yc, f) in enumerate(zip(x, y, flujo)):
        x0, x1 = int(max(xc - 7, 0)), int(min(xc + 8, w))
        y0, y1 = int(max(yc - 7, 0)), int(min(yc + 8, h))
        g = np.exp(-((xx[y0:y1, x0:x1] - xc) ** 2 + (yy[y0:y1, x0:x1] - yc) ** 2) / (2 * sigma ** 2))
        if a.color:
            img[:, y0:y1, x0:x1] += f * colores[i][:, None, None] * g
        else:
            img[y0:y1, x0:x1] += f * g
    if a.color:
        img *= ganancia[:, None, None]
    img += r.normal(0, 0.004, img.shape).astype(np.float32)
    img = np.clip(img, 0, 1)
    escribir_fits(a.salida, img)
    if a.jpeg and not a.color:
        from PIL import Image
        # en el FITS la fila 0 es la de abajo; en un JPEG, la de arriba
        rgb = np.stack([img * 1.05, img * 0.95, img * 0.85], axis=-1)[::-1]
        Image.fromarray((np.clip(rgb, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(a.jpeg, quality=92)

    verdad = {'centro': [ra0, dec0], 'escala': a.escala, 'giro': a.giro, 'tamano': [w, h], 'k1': a.k1,
              'estrellas': int(dentro.sum())}
    if a.color:
        verdad['color'] = [float(g) for g in ganancia]
    with open(a.verdad or a.salida.rsplit('.', 1)[0] + '.json', 'w') as f:
        json.dump(verdad, f, indent=1)
    print(f'{a.salida}: {w}×{h}, {verdad["estrellas"]} estrellas, centro {ra0},{dec0}, {a.escala}″/px, giro {a.giro}°')


if __name__ == '__main__':
    sys.exit(main())
