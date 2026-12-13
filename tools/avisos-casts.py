#!/usr/bin/env python3
"""Recompila (solo análisis de sintaxis, sin generar objetos) cada orden de un
compile_commands.json con -Wcast-function-type y escribe los avisos de clang en la salida.
Se usa junto a tools/casts-wasm.py para encontrar punteros a función que fallarían en wasm:

  tools/avisos-casts.py build/deps/wasm32/pango/compile_commands.json > avisos.log
  tools/casts-wasm.py avisos.log

Hace falta el entorno de Emscripten (source tools/emsdk-env.sh)."""
import json, shlex, subprocess, sys

for e in json.load(open(sys.argv[1])):
    args = shlex.split(e['command']) if 'command' in e else list(e['arguments'])
    if '-o' in args:
        i = args.index('-o'); del args[i:i + 2]
    args += ['-fsyntax-only', '-Wcast-function-type', '-fno-color-diagnostics']
    r = subprocess.run(args, cwd=e['directory'], capture_output=True, text=True)
    sys.stdout.write(r.stderr)
