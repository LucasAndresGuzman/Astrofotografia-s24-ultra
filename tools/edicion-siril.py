#!/usr/bin/env python3
# edicion-siril.py — datos para las pruebas de edición (E10): una imagen lineal sintética como
# la que deja el apilado, y la comparación de dos FITS píxel a píxel.
# SPDX-License-Identifier: GPL-3.0-or-later
#
#   lineal SALIDA.fit [--mono] [--ancho W --alto H] [--semilla S]
#       FITS de 32 bits en coma flotante, valores en [0, 1]: fondo de cielo distinto por canal
#       (como antes de calibrar el color), ruido, un gradiente suave, una nebulosa rojiza y
#       estrellas de colores, algunas casi saturadas. Siempre la misma con la misma semilla.
#   comparar A.fit B.fit [--tolerancia T] [--texto]
#       → JSON {ancho, alto, canales, max_dif, media_dif, iguales} y sale con 1 si el tamaño
#       es distinto o alguna diferencia supera T (por defecto 0: idénticos).
#   zona SIN.fit CON.fit MASCARA.fit [--invertida]
#       sale con 1 si cambió algo fuera de la zona pintada (H3b), o si dentro no cambió nada.
import argparse, importlib.util, json, os, sys
import numpy as np

_tc = importlib.util.spec_from_file_location('tc', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tomas-calibracion.py'))
tc = importlib.util.module_from_spec(_tc)
_tc.loader.exec_module(tc)
leer_fits = tc.leer_fits


def escribir_fits32(ruta, cubo):
    """cubo: (canales, alto, ancho) en float32. Fila 0 abajo, como Siril."""
    c, h, w = cubo.shape
    cab = [f"{'SIMPLE':8}= {'T':>20}", f"{'BITPIX':8}= {-32:>20}", f"{'NAXIS':8}= {3 if c > 1 else 2:>20}",
           f"{'NAXIS1':8}= {w:>20}", f"{'NAXIS2':8}= {h:>20}"]
    if c > 1:
        cab.append(f"{'NAXIS3':8}= {c:>20}")
    cab += [f"{'BSCALE':8}= {1:>20}", f"{'BZERO':8}= {0:>20}", 'END']
    txt = ''.join(x.ljust(80) for x in cab)
    txt = txt.ljust(-(-len(txt) // 2880) * 2880)
    datos = cubo.astype('>f4').tobytes()
    datos += b'\0' * (-len(datos) % 2880)
    with open(ruta, 'wb') as f:
        f.write(txt.encode('ascii') + datos)


def lineal(ruta, mono, ancho, alto, semilla):
    rng = np.random.default_rng(semilla)
    yy, xx = np.mgrid[0:alto, 0:ancho].astype(np.float64)
    fondo = [0.020, 0.024, 0.030] if not mono else [0.022]
    color_neb = [1.0, 0.45, 0.55] if not mono else [1.0]
    canales = len(fondo)
    cubo = np.zeros((canales, alto, ancho))
    # nebulosa: dos gaussianas alargadas
    neb = 0.05 * np.exp(-(((xx - ancho * .55) / (ancho * .18)) ** 2 + ((yy - alto * .45) / (alto * .25)) ** 2))
    neb += 0.02 * np.exp(-(((xx - ancho * .35) / (ancho * .1)) ** 2 + ((yy - alto * .6) / (alto * .12)) ** 2))
    gradiente = 0.008 * (xx / ancho) + 0.004 * (yy / alto)
    for c in range(canales):
        cubo[c] = fondo[c] + gradiente + neb * color_neb[c]
    # estrellas de colores (perfil gaussiano)
    for _ in range(int(ancho * alto / 400)):
        x, y = rng.uniform(0, ancho), rng.uniform(0, alto)
        pico = 0.9 * rng.uniform(0, 1) ** 4 + 0.02
        s = rng.uniform(0.8, 1.8)
        temp = rng.uniform(-1, 1)   # azulada (-1) a rojiza (+1)
        tinte = [1 + .25 * temp, 1.0, 1 - .25 * temp] if not mono else [1.0]
        x0, x1, y0, y1 = int(max(0, x - 8)), int(min(ancho, x + 9)), int(max(0, y - 8)), int(min(alto, y + 9))
        g = pico * np.exp(-((xx[y0:y1, x0:x1] - x) ** 2 + (yy[y0:y1, x0:x1] - y) ** 2) / (2 * s * s))
        for c in range(canales):
            cubo[c, y0:y1, x0:x1] += g * tinte[c]
    cubo += rng.normal(0, 0.0015, cubo.shape)
    escribir_fits32(ruta, np.clip(cubo, 0, 1).astype(np.float32))


def zona(sin, con, mascara, invertida):
    """H3b: donde la máscara vale 0, las dos imágenes son iguales; donde vale 255, no."""
    x, _ = leer_fits(sin)
    y, _ = leer_fits(con)
    m, _ = leer_fits(mascara)
    if invertida:
        m = 255 - m
    dif = np.abs(x - y).max(axis=0)
    fuera, dentro = dif[m == 0], dif[m == 255]
    print(f"  ·    {fuera.size} px fuera (cambio máximo {fuera.max():.1e}), {dentro.size} px dentro (cambio medio {dentro.mean():.3f})")
    return 0 if fuera.size > 1000 and dentro.size > 1000 and fuera.max() < 1e-6 and dentro.mean() > 0.01 else 1


def comparar(a, b, tolerancia, texto=False):
    x, _ = leer_fits(a)
    y, _ = leer_fits(b)
    r = {'forma_a': list(x.shape), 'forma_b': list(y.shape)}
    if x.shape != y.shape:
        r['iguales'] = False
        print(json.dumps(r))
        return 1
    d = np.abs(x - y)
    r.update(canales=x.shape[0] if x.ndim == 3 else 1, max_dif=float(d.max()), media_dif=float(d.mean()),
             distintos=int((d > 0).sum()), iguales=bool(d.max() == 0))
    if texto:
        print('idéntico' if r['iguales'] else
              f"diferencia máxima {r['max_dif']:.2g} en {r['distintos']} de {d.size} valores")
    else:
        print(json.dumps(r))
    return 0 if d.max() <= tolerancia else 1


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='orden', required=True)
    g = sub.add_parser('lineal')
    g.add_argument('salida')
    g.add_argument('--mono', action='store_true')
    g.add_argument('--ancho', type=int, default=320)
    g.add_argument('--alto', type=int, default=200)
    g.add_argument('--semilla', type=int, default=7)
    c = sub.add_parser('comparar')
    c.add_argument('a')
    c.add_argument('b')
    c.add_argument('--tolerancia', type=float, default=0.0)
    c.add_argument('--texto', action='store_true', help='resumen en una línea en vez de JSON')
    z = sub.add_parser('zona')
    z.add_argument('sin')
    z.add_argument('con')
    z.add_argument('mascara')
    z.add_argument('--invertida', action='store_true')
    a = p.parse_args()
    if a.orden == 'zona':
        sys.exit(zona(a.sin, a.con, a.mascara, a.invertida))
    if a.orden == 'lineal':
        lineal(a.salida, a.mono, a.ancho, a.alto, a.semilla)
        return 0
    return comparar(a.a, a.b, a.tolerancia, a.texto)


if __name__ == '__main__':
    sys.exit(main())
