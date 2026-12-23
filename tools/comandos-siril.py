#!/usr/bin/env python3
"""Lista de comandos de Siril para la consola (H4): web/app/comandos-siril.js.

SPDX-License-Identifier: GPL-3.0-or-later
Uso: tools/comandos-siril.py [--comprobar]
  Lee command_list.h y command_def.h de Siril con nuestros parches (build/siril-src-linux o
  build/siril-src-wasm) y escribe nombre, uso, mínimo de argumentos, si vale en un script y la
  descripción en inglés. Con --comprobar no escribe: sale con 1 si el archivo no está al día.
  La lista es la del motor wasm: con JPEG, PNG, TIFF y OpenMP, sin JPEG XL ni lo de Windows.
"""
import html
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "web/app/comandos-siril.js"
DEFINIDAS = {"HAVE_LIBJPEG", "HAVE_LIBPNG", "HAVE_LIBTIFF", "_OPENMP"}
CADENA = r'"(?:[^"\\]|\\.)*"'


def fuente():
    for d in ("siril-src-linux", "siril-src-wasm"):
        p = RAIZ / "build" / d / "src/core"
        if (p / "command_list.h").exists():
            return p
    return None


def texto_c(s):
    """El valor de una o varias cadenas de C seguidas."""
    v = "".join(m[1:-1] for m in re.findall(CADENA, s))
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m[1], m[1]), v)


def activas(texto):
    """Las líneas que quedan tras #ifdef/#ifndef/#else/#endif."""
    pila, r = [], []
    for linea in texto.split("\n"):
        m = re.match(r"\s*#\s*(ifdef|ifndef|if|else|endif)\b\s*(\w*)", linea)
        if not m:
            if all(pila) and not re.match(r"\s*//", linea):   # hay comandos comentados
                r.append(linea)
        elif m[1] == "endif":
            pila.pop()
        elif m[1] == "else":
            pila[-1] = not pila[-1]
        elif m[1] == "if":
            raise SystemExit(f"FALLO: condición sin tratar: {linea}")
        else:
            pila.append((m[2] in DEFINIDAS) == (m[1] == "ifdef"))
    return "\n".join(r)


def generar(p):
    defs = {}
    for nombre in ("command_def.h", "command_extra.h"):
        t = (p / nombre).read_text(encoding="utf-8").replace("\\\n", " ")
        for m in re.finditer(r"^#define\s+(STR_\w+)\s+(.*)$", t, re.M):
            defs[m[1]] = texto_c(m[2])
    lista = (p / "command_list.h").read_text(encoding="utf-8")
    lista = activas(lista[lista.index("static command commands[]"):lista.index("#endif /* SRC_CORE_COMMAND_LIST_H_")])
    filas = []
    patron = rf'\{{\s*({CADENA})\s*,\s*(\d+)\s*,\s*((?:{CADENA}\s*)+),\s*(\w+)\s*,\s*([^{{}}]*?),\s*(TRUE|FALSE)\s*,'
    for m in re.finditer(patron, lista):
        desc = "".join(defs[x] if x in defs else texto_c(x) for x in re.findall(rf"STR_\w+|{CADENA}", re.sub(r"CMD_CAT\(\w+\)", "", m[5])))
        desc = html.unescape(re.sub(r"</?\w+>", "", desc)).strip()
        filas.append([texto_c(m[1]), int(m[2]), texto_c(m[3]), int(m[6] == "TRUE"), desc])
    filas = [f for f in filas if f[0]]   # la fila vacía cierra la lista en C
    esperadas = len(re.findall(r'^\s*\{\s*"\w', lista, re.M))
    if len(filas) != esperadas or not all(f[4] for f in filas):
        raise SystemExit(f"FALLO: {len(filas)} comandos leídos de {esperadas}; sin descripción: {[f[0] for f in filas if not f[4]]}")
    filas.sort(key=lambda f: f[0])
    cab = ("// comandos-siril.js — los comandos de Siril (H4), para completar y revisar en la consola.\n"
           "// SPDX-License-Identifier: GPL-3.0-or-later\n"
           "// Lo genera tools/comandos-siril.py con el código de Siril: no editar a mano.\n"
           "// [nombre, mínimo de argumentos, uso, vale en un script, descripción (en inglés, de Siril)]\n"
           "export const COMANDOS = [\n")
    return cab + "".join(f"  {json.dumps(f, ensure_ascii=False)},\n" for f in filas) + "];\n", len(filas)


def main():
    p = fuente()
    if not p:
        # en CI sin el motor compilado no hay código con parches que mirar
        print("comandos de Siril: sin build/siril-src-*, no se comprueba")
        return 0 if "--comprobar" in sys.argv else 1
    texto, n = generar(p)
    if "--comprobar" in sys.argv:
        ok = SALIDA.exists() and SALIDA.read_text(encoding="utf-8") == texto
        print(f"  {'OK   ' if ok else 'FALLO'} comandos-siril.js al día con Siril ({n} comandos)")
        return 0 if ok else 1
    SALIDA.write_text(texto, encoding="utf-8")
    print(f"{SALIDA.relative_to(RAIZ)}: {n} comandos, {len(texto) // 1024} KB")
    return 0


sys.exit(main())
