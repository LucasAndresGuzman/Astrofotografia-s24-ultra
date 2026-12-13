#!/usr/bin/env python3
"""Imprime la ruta de una fuente libre para las pruebas de texto (DejaVu Sans o, si no está,
Liberation Sans / FreeSans). Sale con error si no encuentra ninguna."""
import os, sys

NOMBRES = ['DejaVuSans.ttf', 'LiberationSans-Regular.ttf', 'FreeSans.ttf']
for nombre in NOMBRES:
    for base in ['/usr/share/fonts', '/usr/local/share/fonts', os.path.expanduser('~/.fonts')]:
        for raiz, _, archivos in os.walk(base):
            if nombre in archivos:
                print(os.path.join(raiz, nombre))
                sys.exit(0)
sys.exit('no hay ninguna fuente de prueba (' + ', '.join(NOMBRES) + ')')
