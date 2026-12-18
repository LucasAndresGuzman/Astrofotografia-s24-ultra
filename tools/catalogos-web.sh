#!/usr/bin/env bash
# Catálogos de estrellas para la astrometría sin conexión de la web (G1).
# Saca de los paquetes de Ubuntu los tres catálogos de KStars que Siril usa en local
# (con el parche 0014 NOMAD es opcional y no se incluye: 1,4 GB):
#   namedstars.dat    estrellas con nombre (Hipparcos)              57 KB
#   unnamedstars.dat  el resto hasta magnitud 8 (Hipparcos)         1,3 MB
#   deepstars.dat     Tycho-2, 2,5 millones de estrellas hasta ~12  77 MB
# y los deja comprimidos con gzip en CARPETA (el sitio los sirve en catalogos/), con
# indice.json (tamaños y SHA-256 sin comprimir, que la página comprueba al descargarlos) y
# las licencias. Los .deb y los .dat se verifican con SHA-256 fijos; la descarga queda en
# caché en build/catalogos-cache.
#   tools/catalogos-web.sh [CARPETA]      (por defecto build/catalogos)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
D="${1:-$ROOT/build/catalogos}"
C="$ROOT/build/catalogos-cache"
U=https://archive.ubuntu.com/ubuntu/pool/universe/k
mkdir -p "$C" "$D"

# paquete  ruta  sha256 del .deb
DEBS=(
  "kstars-data|kstars/kstars-data_3.6.2-2ubuntu5_all.deb|9d4f97c2e1fe981463ade8dd5c85174081335d1844334366ec5d082026969af2"
  "kstars-data-extra-tycho2|kstars-data-extra-tycho2/kstars-data-extra-tycho2_1.1r1-9.1build1_all.deb|0332625d5c4be21c8ae1dfbacc67648e420bb8f0aa2d217fb733be2f4019fe43"
)
# archivo  paquete  clave de Siril  sha256  descripción
DATS=(
  "namedstars.dat|kstars-data|catalogue_namedstars|85cc23d691e5aac323cd65e6ac14a58f2c3e748a683c806853d794cd9a291580|Estrellas con nombre (Hipparcos)"
  "unnamedstars.dat|kstars-data|catalogue_unnamedstars|0215ed1354872d34c6532ae443f49dfb4fc8416a8465f72895abfd6df4d89092|Estrellas hasta magnitud 8 (Hipparcos)"
  "deepstars.dat|kstars-data-extra-tycho2|catalogue_tycho2|136301c017094044d24b74711eeb3d693e908ec6d31c0f217a05565fb4704a00|Tycho-2: 2,5 millones de estrellas hasta magnitud 12"
)

sha() { sha256sum "$1" | cut -d' ' -f1; }

for e in "${DEBS[@]}"; do
  IFS='|' read -r paq ruta suma <<< "$e"
  deb="$C/$(basename "$ruta")"
  if [[ ! -f $deb || $(sha "$deb") != "$suma" ]]; then
    for i in 1 2 3 4; do curl -fsSL -m 900 -o "$deb.part" "$U/$ruta" && break; sleep $((2 ** i)); done
    [[ $(sha "$deb.part") == "$suma" ]] || { echo "SHA-256 distinto en $(basename "$ruta")" >&2; exit 1; }
    mv "$deb.part" "$deb"
  fi
  if [[ ! -d $C/$paq ]]; then
    dpkg-deb -x "$deb" "$C/$paq.tmp" && mv "$C/$paq.tmp" "$C/$paq"
  fi
done

{
  echo '{'
  echo '  "origen": "KStars (paquetes kstars-data 3.6.2 y kstars-data-extra-tycho2 1.1r1 de Ubuntu 24.04)",'
  echo '  "archivos": ['
  n=0
  for e in "${DATS[@]}"; do
    IFS='|' read -r dat paq clave suma desc <<< "$e"
    src="$C/$paq/usr/share/kstars/$dat"
    [[ $(sha "$src") == "$suma" ]] || { echo "SHA-256 distinto en $dat" >&2; exit 1; }
    gz="$C/$dat.gz"
    # -n: sin nombre ni fecha, así el .gz es siempre el mismo
    [[ -f $gz && $gz -nt $src ]] || gzip -9 -n -c "$src" > "$gz"
    cp "$gz" "$D/"
    n=$((n + 1)); coma=","; [[ $n -eq ${#DATS[@]} ]] && coma=""
    printf '    {"archivo": "%s", "clave": "%s", "bytes": %d, "bytesComprimido": %d, "sha256": "%s", "descripcion": "%s"}%s\n' \
      "$dat" "$clave" "$(stat -c %s "$src")" "$(stat -c %s "$gz")" "$suma" "$desc" "$coma"
  done
  echo '  ]'
  echo '}'
} > "$D/indice.json"

{
  cat "$ROOT/siril/src/io/kstars/KStars_catalogues_LICENSES.txt"
  for e in "${DEBS[@]}"; do
    IFS='|' read -r paq _ _ <<< "$e"
    printf '\n\n===== debian/copyright de %s =====\n\n' "$paq"
    cat "$C/$paq/usr/share/doc/$paq/copyright"
  done
} > "$D/LICENCIAS.txt"
echo "catálogos en $D ($(du -sh "$D" | cut -f1))"
