#!/usr/bin/env bash
# Capturas de referencia de la interfaz (E1): web/app con el motor simulado, en móvil y
# escritorio, tema oscuro y rojo nocturno. No necesita el motor wasm.
#   tools/capturas-web.sh            captura en build/capturas/ y compara con las referencias
#   tools/capturas-web.sh --nuevas   además copia las capturas como nuevas referencias
#   SIN_COMPARAR=1 tools/capturas-web.sh   solo captura y comprueba (integración continua)
# Referencias: web/pruebas/capturas/ (en el repositorio). Las fuentes del sistema cambian el
# texto de un equipo a otro, así que la comparación vale en este entorno; en otro, generar
# referencias propias con --nuevas.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/capturas"
REF="$ROOT/web/pruebas/capturas"
rm -rf "$O"; mkdir -p "$O"
# catálogos de estrellas falsos y pequeños para la tarjeta de Ajustes (G1b)
python3 -I "$ROOT/tools/catalogos-prueba.py" "$O/catalogos"

PUERTO=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
node "$ROOT/tools/servidor-web.mjs" --puerto "$PUERTO" /app/="$ROOT/web/app" /motor/="$ROOT/web/motor" /pruebas/="$ROOT/web/pruebas" /catalogos/="$O/catalogos" > "$O/servidor.log" 2>&1 &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null' EXIT
for _ in $(seq 50); do grep -q escuchando "$O/servidor.log" && break; sleep 0.1; done

# Cada forma y tema (movil-oscuro, movil-rojo, …) en su propio navegador, varias a la vez (H1):
# no comparten nada. SOLO=forma-tema corre una sola. A la vez, como mucho PARALELO (los núcleos).
capturas() {
  local formas="${SOLO:-movil-oscuro movil-rojo escritorio-oscuro escritorio-rojo tableta-oscuro}" mal=0 f
  export ROOT O PUERTO
  tr ' ' '\n' <<< "$formas" | xargs -P "${PARALELO:-$(nproc)}" -I{} bash -c \
    'SOLO={} node "$ROOT/tools/capturas-web.mjs" "http://127.0.0.1:$PUERTO/app/" "$O/png" "$@" > "$O/{}.log" 2>&1; echo $? > "$O/{}.salida"' _ "$@" || true
  for f in $formas; do
    cat "$O/$f.log"
    [[ $(cat "$O/$f.salida" 2>/dev/null) == 0 ]] || { echo "FALLO en $f"; mal=1; }
  done
  return $mal
}
if [[ ${1:-} == --nuevas ]]; then
  capturas
  rm -rf "$REF"; mkdir -p "$REF"
  cp "$O"/png/*.png "$REF"/
  echo "referencias nuevas en web/pruebas/capturas/ ($(ls "$REF" | wc -l) capturas)"
elif [[ ${SIN_COMPARAR:-0} == 1 ]]; then
  capturas
else
  capturas "$REF"
fi
