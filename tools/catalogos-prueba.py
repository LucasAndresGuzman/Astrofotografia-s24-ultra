#!/usr/bin/env python3
"""Catálogos de estrellas falsos y pequeños para las capturas de la interfaz (G1b).

Mismos nombres, índice y formato (gzip + indice.json con SHA-256) que tools/catalogos-web.sh,
pero con unos cientos de kB de bytes inventados: la tarjeta de Ajustes los descarga y los
comprueba como los de verdad, sin bajar 39 MB en cada captura. Siempre salen iguales.
    tools/catalogos-prueba.py CARPETA
"""
import gzip
import hashlib
import json
import random
import sys
from pathlib import Path

ARCHIVOS = [
    ('namedstars.dat', 'catalogue_namedstars', 58_138, 'Estrellas con nombre (Hipparcos)'),
    ('unnamedstars.dat', 'catalogue_unnamedstars', 132_642, 'Estrellas hasta magnitud 8 (Hipparcos)'),
    ('deepstars.dat', 'catalogue_tycho2', 771_985, 'Tycho-2: 2,5 millones de estrellas hasta magnitud 12'),
]


def main():
    d = Path(sys.argv[1])
    d.mkdir(parents=True, exist_ok=True)
    r = random.Random(12)
    indice = {'origen': 'catálogos de prueba (tools/catalogos-prueba.py)', 'archivos': []}
    for nombre, clave, n, desc in ARCHIVOS:
        # medio aleatorio, medio repetido: se comprime más o menos como los de verdad
        datos = bytes(r.getrandbits(8) if i % 2 else (i // 64) & 0xff for i in range(n))
        gz = gzip.compress(datos, compresslevel=9, mtime=0)
        (d / f'{nombre}.gz').write_bytes(gz)
        indice['archivos'].append({'archivo': nombre, 'clave': clave, 'bytes': n, 'bytesComprimido': len(gz),
                                   'sha256': hashlib.sha256(datos).hexdigest(), 'descripcion': desc})
    (d / 'indice.json').write_text(json.dumps(indice, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()
