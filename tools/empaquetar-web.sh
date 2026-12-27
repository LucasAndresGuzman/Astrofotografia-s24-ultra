#!/usr/bin/env bash
# Paquete de publicación de la versión web (I4): el sitio en un .zip con su suma SHA-256 y un LEEME
# con cómo abrirlo y de dónde sale el código (GPL). Lo hace la integración continua con cada etiqueta v*.
#   tools/empaquetar-web.sh VERSION [SITIO]   (SITIO: build/sitio, de tools/montar-web.sh)
# Deja build/publicacion/astro-web-VERSION.zip y .zip.sha256
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="${1:?falta la versión, por ejemplo v0.1.0}"
[[ $V =~ ^v[0-9]+(\.[0-9]+)*(-[0-9A-Za-z.]+)?$ ]] || { echo "versión no válida: $V (ejemplo: v0.1.0, v0.1.0-beta1)" >&2; exit 2; }
SITIO="${2:-$ROOT/build/sitio}"
[[ -f $SITIO/version.json ]] || { echo "falta el sitio: tools/montar-web.sh" >&2; exit 1; }
O="$ROOT/build/publicacion"; N="astro-web-$V"
rm -rf "$O"; mkdir -p "$O/$N"
cp -r "$SITIO/." "$O/$N/"
cp "$ROOT/LICENSE" "$O/$N/"
cat > "$O/$N/LEEME.txt" <<TXT
ASTRO $V, versión web

Para usarla sin internet, desde esta carpeta:
  python3 -m http.server 8000
y abrir http://localhost:8000/app/ en Chrome. Abrir index.html con doble clic no funciona.

Licencia: GPL-3.0 o posterior. El procesado lo hace Siril, del equipo free-astro; esta no es una
versión oficial. Código fuente completo de este paquete:
  https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra
  commit $(git -C "$ROOT" rev-parse HEAD)
  Siril $(git -C "$ROOT/siril" rev-parse HEAD) con los parches de native/patches/
TXT
python3 -I - "$O" "$N" <<'PY'
import shutil, sys
shutil.make_archive(f'{sys.argv[1]}/{sys.argv[2]}', 'zip', sys.argv[1], sys.argv[2])
PY
rm -rf "${O:?}/$N"
(cd "$O" && sha256sum "$N.zip" > "$N.zip.sha256" && du -h "$N.zip" && cat "$N.zip.sha256")
