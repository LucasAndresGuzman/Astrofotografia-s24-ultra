#!/usr/bin/env python3
"""Comprueba un PNG sin bibliotecas externas (solo zlib): tamaño, color de un píxel y
cantidad de «tinta» (píxeles oscuros sobre fondo claro, p. ej. texto).

  comprueba-png.py archivo.png [--tam ANCHOxALTO] [--pixel X,Y=RRGGBB] [--tinta N]
"""
import argparse, struct, sys, zlib


def lee_png(ruta):
    datos = open(ruta, 'rb').read()
    if datos[:8] != b'\x89PNG\r\n\x1a\n':
        sys.exit(f'{ruta}: no es PNG')
    pos, idat, ihdr = 8, b'', None
    while pos < len(datos):
        n, tipo = struct.unpack('>I4s', datos[pos:pos + 8])
        cuerpo = datos[pos + 8:pos + 8 + n]
        if tipo == b'IHDR':
            ihdr = struct.unpack('>IIBBBBB', cuerpo)
        elif tipo == b'IDAT':
            idat += cuerpo
        pos += 12 + n
    ancho, alto, prof, color, _, _, entrelazado = ihdr
    canales = {2: 3, 6: 4}.get(color)
    if prof != 8 or canales is None or entrelazado:
        sys.exit(f'{ruta}: formato no soportado (prof {prof}, color {color})')
    crudo, bpp, fila = zlib.decompress(idat), canales, ancho * canales
    filas, previa = [], bytearray(fila)
    for y in range(alto):
        f = crudo[y * (fila + 1)]
        linea = bytearray(crudo[y * (fila + 1) + 1:(y + 1) * (fila + 1)])
        for i in range(fila):
            a = linea[i - bpp] if i >= bpp else 0
            b = previa[i]
            c = previa[i - bpp] if i >= bpp else 0
            if f == 1: linea[i] = (linea[i] + a) & 255
            elif f == 2: linea[i] = (linea[i] + b) & 255
            elif f == 3: linea[i] = (linea[i] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                linea[i] = (linea[i] + pr) & 255
        filas.append(linea)
        previa = linea
    return ancho, alto, canales, filas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('png')
    ap.add_argument('--tam')
    ap.add_argument('--pixel', action='append', default=[])
    ap.add_argument('--tinta', type=int)
    a = ap.parse_args()
    ancho, alto, can, filas = lee_png(a.png)
    ok = True
    if a.tam and a.tam != f'{ancho}x{alto}':
        print(f'tamaño {ancho}x{alto}, se esperaba {a.tam}'); ok = False
    for p in a.pixel:
        xy, rgb = p.split('=')
        x, y = map(int, xy.split(','))
        real = bytes(filas[y][x * can:x * can + 3]).hex()
        if real != rgb.lower():
            print(f'píxel ({x},{y}) = {real}, se esperaba {rgb}'); ok = False
    if a.tinta is not None:
        oscuros = sum(1 for f in filas for i in range(0, len(f), can) if max(f[i:i + 3]) < 128)
        print(f'{a.png}: {ancho}x{alto}, {oscuros} píxeles oscuros')
        if oscuros < a.tinta:
            print(f'poca tinta: {oscuros} < {a.tinta}'); ok = False
    print('PNG ok' if ok else 'PNG MAL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
