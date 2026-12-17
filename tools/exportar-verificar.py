#!/usr/bin/env python3
# exportar-verificar.py — comprueba que un archivo exportado (E12) se abre bien fuera de Siril y
# que tiene la imagen que tiene que tener.
# SPDX-License-Identifier: GPL-3.0-or-later
#
#   exportar-verificar.py ORIGEN.fit EXPORTADO [--maxdim N] [--estirar] [--bits B]
#
# Abre EXPORTADO con dos lectores independientes de Siril:
#   - el de Python de cada formato: Pillow (JPG; PNG, que abre a 8 bits), tifffile (TIFF de 8, 16
#     y 32 bits) y astropy (FITS), que es el que usa la astronomía;
#   - ImageMagick: formato, tamaño y profundidad (`identify`) y, en PNG, los valores de 16 bits
#     (`convert … -depth 16 rgb:-`), que Pillow no lee.
# Y compara los píxeles con ORIGEN.fit (lo que la app cargó: editado.fit o resultado.fit),
# leído con tomas-calibracion.py:
#   - tamaño: el del origen, o reducido a --maxdim de lado mayor;
#   - orientación: en FITS la fila 0 es la de abajo; en JPG, PNG y TIFF, la de arriba. Se
#     comprueba que la imagen no salga volteada (la correlación con la volteada es peor);
#   - valores: con --estirar el origen es lineal y la app lo estiró antes de guardar: se mira la
#     correlación de rangos (vale con cualquier estirado creciente; ≥ 0,95). Si no, la correlación normal
#     y la diferencia media dentro de la cuantización del formato (JPG: 6/255 por la compresión;
#     8 bits: 1/255; 16 bits: 2/65535; 32 bits y FITS: 1e-6).
# Escribe una línea JSON y sale con 1 si algo falla.
import argparse, importlib.util, json, os, re, subprocess, sys
import numpy as np

_tc = importlib.util.spec_from_file_location('tc', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tomas-calibracion.py'))
tc = importlib.util.module_from_spec(_tc)
_tc.loader.exec_module(tc)


def leer_origen(ruta):
    d = tc.leer_fits(ruta)
    d = d[0] if isinstance(d, tuple) else d
    d = np.asarray(d, dtype=np.float64)
    return d if d.ndim == 3 else d[None]          # (canales, alto, ancho), fila 0 abajo


def abrir(ruta, formato):
    """→ (canales, alto, ancho) en [0, 1], fila 0 ARRIBA salvo FITS; y la profundidad leída."""
    if formato == 'fit':
        from astropy.io import fits
        with fits.open(ruta) as h:
            d = np.asarray(h[0].data, dtype=np.float64)
            bits = h[0].header['BITPIX']
        return (d if d.ndim == 3 else d[None]), bits
    if formato == 'tif':
        import tifffile
        with tifffile.TiffFile(ruta) as t:
            d = t.asarray()
            bits = t.pages[0].bitspersample
        escala = {8: 255, 16: 65535}.get(bits, 1)
        d = d.astype(np.float64) / escala
        return (np.moveaxis(d, -1, 0) if d.ndim == 3 else d[None]), bits
    from PIL import Image
    im = Image.open(ruta)
    im.load()
    if formato == 'png':
        # Pillow lo abre (a 8 bits); los 16 bits de verdad, con ImageMagick
        w, h = im.size
        crudo = subprocess.run(['convert', ruta, '-depth', '16', '-endian', 'MSB', 'rgb:-'], capture_output=True, check=True).stdout
        d = np.frombuffer(crudo, dtype='>u2').reshape(h, w, 3).astype(np.float64) / 65535
        return np.moveaxis(d, -1, 0), 16
    d = np.asarray(im.convert('RGB'), dtype=np.float64) / 255
    return np.moveaxis(d, -1, 0), 8


def identify(ruta):
    r = subprocess.run(['identify', ruta], capture_output=True, text=True)
    m = re.search(r' (JPEG|PNG|TIFF|FITS) (\d+)x(\d+) .* (\d+)-bit', r.stdout)
    if r.returncode or not m:
        return None
    return {'formato': m[1], 'ancho': int(m[2]), 'alto': int(m[3]), 'bits': int(m[4])}


def reducir(d, w, h):
    """Promedio por bloques aproximado (para comparar con un resample de Siril)."""
    from PIL import Image
    return np.stack([np.asarray(Image.fromarray(c.astype(np.float32), mode='F').resize((w, h), Image.BILINEAR)) for c in d])


def correlacion(a, b):
    a, b = a.ravel() - a.mean(), b.ravel() - b.mean()
    return float((a @ b) / np.sqrt((a @ a) * (b @ b) + 1e-30))


def rangos(a):
    a = a.ravel()
    r = np.empty(a.size)
    r[np.argsort(a, kind='stable')] = np.arange(a.size)
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('origen')
    ap.add_argument('exportado')
    ap.add_argument('--maxdim', type=int)
    ap.add_argument('--estirar', action='store_true')
    ap.add_argument('--bits', type=int)
    a = ap.parse_args()
    formato = {'.jpg': 'jpg', '.jpeg': 'jpg', '.png': 'png', '.tif': 'tif', '.tiff': 'tif', '.fit': 'fit', '.fits': 'fit'}[os.path.splitext(a.exportado)[1].lower()]
    r = {'archivo': os.path.basename(a.exportado), 'formato': formato, 'ok': False}
    fallos = []
    o = leer_origen(a.origen)
    c, h, w = o.shape
    if a.maxdim and max(w, h) > a.maxdim:
        f = a.maxdim / max(w, h)
        w, h = max(1, int(w * f + 0.5)), max(1, int(h * f + 0.5))   # como Siril y la app
    r['esperado'] = f'{w}×{h}'
    try:
        d, bits = abrir(a.exportado, formato)
    except Exception as e:      # noqa: BLE001 — «no se abre» es justo lo que se mide
        fallos.append(f'no se abre: {e}')
        d, bits = None, None
    im = identify(a.exportado)
    r['imagemagick'] = im
    if not im:
        fallos.append('ImageMagick no lo abre')
    else:
        if (im['ancho'], im['alto']) != (w, h):
            fallos.append(f"ImageMagick: {im['ancho']}×{im['alto']}")
        if a.bits and im['bits'] != a.bits:
            fallos.append(f"ImageMagick: {im['bits']} bits, se esperaban {a.bits}")
    if d is not None:
        r['leido'] = f'{d.shape[2]}×{d.shape[1]}, {d.shape[0]} canales, {bits} bits'
        if d.shape != (c, h, w):
            fallos.append(f'tamaño leído {d.shape}, se esperaba {(c, h, w)}')
        else:
            ref = o if (w, h) == (o.shape[2], o.shape[1]) else reducir(o, w, h)
            if formato != 'fit':
                ref = ref[:, ::-1, :]                    # el FITS va de abajo arriba
            if a.estirar:
                # cada canal por separado: el estirado es creciente en cada uno
                cor = float(np.mean([correlacion(rangos(d[k]), rangos(ref[k])) for k in range(c)]))
                cor_volteada = float(np.mean([correlacion(rangos(d[k]), rangos(ref[k, ::-1, :])) for k in range(c)]))
            else:
                cor, cor_volteada = correlacion(d, ref), correlacion(d, ref[:, ::-1, :])
            r['correlacion'] = round(cor, 5)
            r['correlacion_volteada'] = round(cor_volteada, 5)
            # con estirado, los empates de 8 bits del fondo oscuro bajan la correlación de rangos
            if cor < (0.95 if a.estirar else 0.98):
                fallos.append(f'no se parece al origen (correlación {cor:.4f})')
            if cor_volteada >= cor:
                fallos.append('sale volteada')
            if not a.estirar and (w, h) == (o.shape[2], o.shape[1]):
                dif = float(np.abs(d - np.clip(ref, 0, 1)).mean())
                limite = 6 / 255 if formato == 'jpg' else {8: 1 / 255, 16: 2 / 65535}.get(bits if formato != 'fit' else 0, 1e-6)
                r['diferencia_media'] = float(f'{dif:.3g}')
                if dif > limite:
                    fallos.append(f'diferencia media {dif:.3g} > {limite:.3g}')
    r['ok'] = not fallos
    if fallos:
        r['fallos'] = fallos
    print(json.dumps(r, ensure_ascii=False))
    sys.exit(0 if r['ok'] else 1)


if __name__ == '__main__':
    main()
