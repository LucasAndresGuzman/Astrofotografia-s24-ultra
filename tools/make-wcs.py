#!/usr/bin/env python3
# make-wcs.py — FITS mínimo (64x64, 16 bits) con WCS centrado en M42 (C3/C4).
# SPDX-License-Identifier: GPL-3.0-or-later
# catsearch exige una imagen con solución astrométrica (CD o PC, no basta CDELT) y busca
# primero en los catálogos locales ($APPDIR/usr/share/siril/catalogue): así la prueba
# obliga a Siril a leer los datos del paquete.
# Uso: tools/make-wcs.py SALIDA.fit
import sys
import numpy as np

h = {"SIMPLE": True, "BITPIX": 16, "NAXIS": 2, "NAXIS1": 64, "NAXIS2": 64,
     "BZERO": 32768, "BSCALE": 1, "CTYPE1": "'RA---TAN'", "CTYPE2": "'DEC--TAN'",
     "CRVAL1": 83.8221, "CRVAL2": -5.3911, "CRPIX1": 32.5, "CRPIX2": 32.5,
     "CD1_1": -0.001, "CD1_2": 0.0, "CD2_1": 0.0, "CD2_2": 0.001, "EQUINOX": 2000.0}

def card(k, v):
    v = "T" if v is True else str(v)
    return f"{k:<8}= {v:>20}".ljust(80)

txt = "".join(card(k, v) for k, v in h.items()) + "END".ljust(80)
txt = txt.ljust(-(-len(txt) // 2880) * 2880)
datos = (np.full((64, 64), 1000, np.int32) - 32768).astype(">i2").tobytes()
datos = datos.ljust(-(-len(datos) // 2880) * 2880, b"\0")
open(sys.argv[1], "wb").write(txt.encode() + datos)
