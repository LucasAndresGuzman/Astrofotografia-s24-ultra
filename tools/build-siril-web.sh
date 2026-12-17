#!/usr/bin/env bash
# Compila el motor web de Siril (W9): libsiril.a de build/siril-wasm + el puente
# native/puente/siril_puente.c, como módulo de Emscripten para cargar en un Web Worker
# (o en Node para pruebas). Necesita antes tools/build-siril-wasm.sh.
#   tools/build-siril-web.sh          (DEPURAR=1: con nombres de función en las trazas;
#                                      ENLACE_EXTRA="…": objetos u opciones de enlace extra)
# Salida: build/siril-web/siril-motor.js y siril-motor.wasm
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh" >/dev/null
B="$ROOT/build/siril-wasm"
O="$ROOT/build/siril-web"
[[ -f $B/src/libsiril.a ]] || { echo "falta $B/src/libsiril.a: ejecutá tools/build-siril-wasm.sh" >&2; exit 1; }
mkdir -p "$O"

python3 -I - "$ROOT" "$B" "$O" <<'PY'
import json, os, shlex, subprocess, sys
root, b, o = sys.argv[1:4]
# 1. compilar el puente con las mismas opciones que main-cli.c
cc = next(e for e in json.load(open(f"{b}/compile_commands.json")) if e["file"].endswith("src/main-cli.c"))
# quitar -MD/-MQ/-MF (dependencias de ninja) y el fuente main-cli.c
limpio, salta = [], False
for a in shlex.split(cc["command"]):
    if salta: salta = False; continue
    if a in ("-MQ", "-MF"): salta = True; continue
    if a == "-MD" or a.endswith("main-cli.c"): continue
    limpio.append(a)
i = limpio.index("-o"); limpio[i + 1] = f"{o}/siril_puente.o"
limpio += ["-DPUENTE_OPFS", "-I", f"{root}/native/puente", f"{root}/native/puente/siril_puente.c"]
subprocess.run(limpio, cwd=cc["directory"], check=True)

# 2. enlazar con la orden de siril-cli, cambiando main-cli.c.o por el puente
cmd = subprocess.run(["ninja", "-C", b, "-t", "commands", "src/siril-cli.js"], capture_output=True,
                     text=True, check=True).stdout.strip().splitlines()[-1]
args = shlex.split(cmd)
fuera = {"-sNODERAWFS=1", "-sEXIT_RUNTIME=1"}
nuevo, salta = [], False
for a in args:
    if salta: salta = False; continue
    if a == "-o": salta = True; continue
    if a in fuera or a.startswith("-sPTHREAD_POOL_SIZE"): continue
    if a.endswith("main-cli.c.o"): a = f"{o}/siril_puente.o"
    nuevo.append(a)
exportadas = ",".join("_siril_puente_" + f for f in
                      ("iniciar", "montar_opfs", "enviar", "eventos", "liberar", "memoria", "limitar_memoria", "espacio_libre", "ocupado",
                       "cancelar"))
nuevo += ["-o", f"{o}/siril-motor.js",
          "-sMODULARIZE=1", "-sEXPORT_ES6=1", "-sEXPORT_NAME=crearMotorSiril",
          "-sENVIRONMENT=web,worker,node",
          f"-sEXPORTED_FUNCTIONS={exportadas}",
          "-sEXPORTED_RUNTIME_METHODS=ccall,cwrap,UTF8ToString,FS",
          "-sFORCE_FILESYSTEM=1",
          # WasmFS: sistema de archivos en C++ con un motor para OPFS (archivos en disco del
          # navegador, sin pasar por la memoria wasm)
          "-sWASMFS=1",
          # Workers creados al arrancar: uno por núcleo para OpenMP (W11), más el hilo del
          # motor y el de OPFS. Así una región paralela no espera a que se cree un Worker
          # (crearlo exige volver al bucle de eventos del hilo principal del módulo).
          "-sPTHREAD_POOL_SIZE=navigator.hardwareConcurrency+2",
          "-sINITIAL_MEMORY=64MB"]
if os.environ.get("DEPURAR"):
    nuevo.append("--profiling-funcs")   # nombres de función en las trazas
nuevo += shlex.split(os.environ.get("ENLACE_EXTRA", ""))  # depuración: objetos u opciones extra
subprocess.run(nuevo, cwd=b, check=True)
PY
ls -la "$O"/siril-motor.*
