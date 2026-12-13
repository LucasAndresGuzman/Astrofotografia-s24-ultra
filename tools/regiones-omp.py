#!/usr/bin/env python3
"""Cuenta las variables que recibe cada región paralela de OpenMP en un build de Meson (W11).

En WebAssembly el runtime de OpenMP de Emscripten llama a cada región con un número exacto
de argumentos y solo admite hasta 32 (más: "Too many args to microtask" y el programa
termina). Compila cada unidad de compile_commands.json a IR de LLVM y busca las llamadas a
__kmpc_fork_call. Sale con 1 si alguna pasa del límite.

  tools/regiones-omp.py [build/siril-wasm] [--limite 32]
Necesita el entorno de Emscripten (source tools/emsdk-env.sh).
"""
import argparse, collections, concurrent.futures as cf, json, os, re, shlex, subprocess, sys, tempfile

ap = argparse.ArgumentParser()
ap.add_argument('build', nargs='?', default='build/siril-wasm')
ap.add_argument('--limite', type=int, default=32)
args = ap.parse_args()

unidades = json.load(open(os.path.join(args.build, 'compile_commands.json')))
patron = re.compile(rb'__kmpc_fork_call\(ptr [^,]+, i32 (\d+),')

def analizar(e, tmp):
    a, limpio, salta = shlex.split(e['command']), [], False
    for x in a:
        if salta: salta = False; continue
        if x in ('-MQ', '-MF', '-o'): salta = True; continue
        if x in ('-MD', '-c'): continue
        limpio.append(x)
    salida = os.path.join(tmp, f'{abs(hash(e["file"]))}.ll')
    r = subprocess.run(limpio + ['-S', '-emit-llvm', '-O0', '-o', salida], cwd=e['directory'],
                       capture_output=True)
    if r.returncode:
        return e['file'], None
    with open(salida, 'rb') as f:
        return e['file'], [int(n) for n in patron.findall(f.read())]

conteo, peores, fallos = collections.Counter(), [], []
with tempfile.TemporaryDirectory() as tmp, cf.ThreadPoolExecutor(os.cpu_count()) as ex:
    for archivo, ns in ex.map(lambda e: analizar(e, tmp), unidades):
        if ns is None:
            fallos.append(archivo); continue
        for n in ns:
            conteo[n] += 1
            peores.append((n, os.path.normpath(archivo).split('siril-src-wasm/')[-1]))

total = sum(conteo.values())
print(f'{len(unidades)} unidades, {total} regiones paralelas' + (f', {len(fallos)} sin analizar' if fallos else ''))
for n, archivo in sorted(peores, reverse=True)[:5]:
    print(f'  {n:3d} variables  {archivo}')
exceso = [p for p in peores if p[0] > args.limite]
if exceso:
    print(f'FALLO: {len(exceso)} regiones pasan de {args.limite} variables')
    sys.exit(1)
print(f'OK: ninguna pasa de {args.limite}')
