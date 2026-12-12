#!/usr/bin/env python3
# Compara lo que LibRaw leyó de un DNG (native/deps/tests/libraw-dng.c) con lo esperado
# (tools/make-dng.py --json). Uso: compara-libraw.py esperado.json leido.json
import json, sys
e, l = (json.load(open(f)) for f in sys.argv[1:])
fallos = 0
def chk(nombre, ok, det=""):
    global fallos
    print(f"  {'ok  ' if ok else 'FALLA'} {nombre} {det}")
    fallos += not ok
chk("es DNG", l["dng"] == 1)
chk("tamaño", (l["width"], l["height"]) == (e["width"], e["height"]), f'{l["width"]}x{l["height"]}')
chk("patrón Bayer", l["pattern"] == e["pattern"], l["pattern"])
chk("nivel de negro", l["black"] == e["black"], str(l["black"]))
chk("nivel de blanco", l["maximum"] == e["maximum"], str(l["maximum"]))
chk("píxeles de control", l["pixels"] == e["pixels"])
chk("suma de todos los píxeles", l["sum"] == e["sum"], str(l["sum"]))
print(f'  LibRaw {l["version"]}')
sys.exit(1 if fallos else 0)
