#!/usr/bin/env bash
# Depuración de cuelgues del motor wasm (W11): compila una copia de emscripten_futex_wait de
# Emscripten que espera en tramos de 200 ms en vez de sin límite. Así cualquier hilo bloqueado
# (mutex, condición, join) vuelve a wasm cada 200 ms y tools/pilas-navegador.mjs puede
# pausarlo y enseñar su pila. Un tramo agotado cuenta como despertada espuria, que los futex
# permiten: el programa se comporta igual. Solo para depurar, nunca en el motor publicado.
#   tools/futex-troceado.sh
#   DEPURAR=1 ENLACE_EXTRA=build/depuracion/futex-troceado.o tools/build-siril-web.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/emsdk-env.sh" >/dev/null
EM=/opt/emsdk/upstream/emscripten/system/lib
O="$ROOT/build/depuracion"
mkdir -p "$O"
python3 -I - "$EM/pthread/emscripten_futex_wait.c" "$O/futex-troceado.c" <<'PY'
import sys
s = open(sys.argv[1]).read()
viejo = '''  int64_t max_wait_ns = ATOMICS_WAIT_DURATION_INFINITE;
  if (max_wait_ms != INFINITY) {'''
assert viejo in s, "emscripten_futex_wait.c cambió: revisar este script"
s = s.replace(viejo, '''  int64_t max_wait_ns = 200000000; /* tramos de 200 ms para poder pausar */
  if (max_wait_ms == INFINITY || max_wait_ms >= 200) timeout_adjusted = true; /* = espuria */
  if (max_wait_ms != INFINITY && max_wait_ms < 200) {''')
# solo existe con -sPTHREADS_PROFILING
s = "\n".join(l for l in s.splitlines() if "emscripten_conditional_set_current_thread_status" not in l)
open(sys.argv[2], "w").write(s + "\n")
PY
emcc -O1 -pthread -D_GNU_SOURCE -I"$EM/libc/musl/src/internal" -I"$EM/libc/musl/src/include" \
  -I"$EM/libc/musl/arch/emscripten" -I"$EM/pthread" -I"$EM/libc" \
  -c "$O/futex-troceado.c" -o "$O/futex-troceado.o"
echo "listo: ENLACE_EXTRA=$O/futex-troceado.o"
