#!/usr/bin/env bash
# Trae cambios nuevos de Siril (I4): lleva los parches de native/patches/ de la versión del
# submódulo a otra, y solo si encajan todos cambia el submódulo y los parches.
#   tools/actualizar-siril.sh [REF]      empieza (REF: rama, etiqueta o commit entero; por defecto master)
#   tools/actualizar-siril.sh --seguir   sigue después de resolver un conflicto
#   tools/actualizar-siril.sh --quitar PARCHE   quita uno que encaja pero ya no hace falta
#   tools/actualizar-siril.sh --aplicar  escribe native/patches/ y mueve siril/ a la versión nueva
# Trabaja en build/actualizar-siril/mezcla, un repositorio aparte: cada parche es un commit sobre la
# versión de ahora y se pasa a la nueva con git cherry-pick (mezcla a tres bandas). Con un conflicto
# se para y dice qué hacer. Hasta --aplicar no cambia nada del proyecto. Pasos: docs/actualizar-siril.md
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="$ROOT/build/actualizar-siril"
M="$O/mezcla"
P="$ROOT/native/patches"
INTERNOS="subprojects/librtprocess subprojects/yyjson"   # los submódulos de Siril que compilamos
g() { git -C "$M" -c user.name=actualizar-siril -c user.email=noreply@example.com -c core.autocrlf=false -c commit.gpgsign=false "$@"; }
falla() { echo "$*" >&2; exit 1; }

# el contenido de una copia de Siril (con sus submódulos internos) como un commit de la mezcla
foto() {  # carpeta, mensaje
  find "$M" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  tar -C "$1" --exclude=.git -cf - . | tar -C "$M" -xf -
  g add -A -f . && g commit -q --allow-empty -m "$2"
}

empezar() {
  local ref="$1" p viejo nuevo
  [[ -z $(git -C "$ROOT" status --porcelain -- siril native/patches) ]] || falla "hay cambios sin guardar en siril/ o native/patches/"
  rm -rf "$O"; mkdir -p "$M"
  viejo=$(git -C "$ROOT/siril" rev-parse HEAD)
  git -C "$ROOT/siril" submodule --quiet update --init --depth 1 $INTERNOS
  git init -q "$O/nuevo"
  git -C "$O/nuevo" remote add origin "$(git -C "$ROOT" config -f .gitmodules submodule.siril.url)"
  git -C "$O/nuevo" fetch -q --depth 1 origin "$ref"
  git -C "$O/nuevo" checkout -q FETCH_HEAD
  git -C "$O/nuevo" submodule --quiet update --init --depth 1 $INTERNOS
  nuevo=$(git -C "$O/nuevo" rev-parse HEAD)
  [[ $viejo != "$nuevo" ]] || { echo "siril/ ya está en ${nuevo:0:7}"; exit 0; }
  echo "De ${viejo:0:7} ($(git -C "$ROOT/siril" log -1 --format=%cs)) a ${nuevo:0:7} ($(git -C "$O/nuevo" log -1 --format=%cs))"

  g init -q -b antes
  foto "$ROOT/siril" "siril $viejo"; g tag base-vieja
  for p in "$P"/[0-9]*.patch; do
    patch -d "$M" -p1 --forward --fuzz=0 --quiet --no-backup-if-mismatch < "$p" || falla "$(basename "$p") no aplica ni en la versión de ahora"
    g add -A -f .; g commit -q -m "$(basename "$p")"
  done
  g tag parches-viejos
  g checkout -q -b despues base-vieja
  foto "$O/nuevo" "siril $nuevo"; g tag base-nueva
  g rev-list --reverse base-vieja..parches-viejos > "$O/pendientes"
  : > "$O/informe"
  seguir
}

seguir() {
  local c n
  [[ -f $O/pendientes ]] || falla "no hay ninguna actualización empezada"
  if g rev-parse -q --verify CHERRY_PICK_HEAD > /dev/null; then   # el conflicto que se acaba de resolver
    n=$(g log -1 --format=%s CHERRY_PICK_HEAD)
    [[ -z $(g diff --name-only --diff-filter=U) ]] || falla "$n: quedan archivos sin «git add»: $(g diff --name-only --diff-filter=U | tr '\n' ' ')"
    ! g diff --cached | grep -qE '^\+(<<<<<<<|>>>>>>>) ' || falla "$n: quedan marcas de conflicto"
    if g diff --cached --quiet; then g cherry-pick --skip; echo "$n: sobra" | tee -a "$O/informe"
    else g -c core.editor=true cherry-pick --continue > /dev/null; echo "$n: rehecho a mano" | tee -a "$O/informe"; fi
    sed -i 1d "$O/pendientes"
  fi
  while read -r c < "$O/pendientes"; do
    n=$(g log -1 --format=%s "$c")
    if g cherry-pick "$c" > "$O/pick.log" 2>&1; then echo "$n: bien" | tee -a "$O/informe"
    elif [[ -n $(g diff --name-only --diff-filter=U) ]]; then
      echo "$n: CONFLICTO en $(g diff --name-only --diff-filter=U | tr '\n' ' ')
  Resolver en $M y «git add» de cada archivo; si el parche ya sobra, dejarlos como en HEAD
  (git checkout HEAD -- ARCHIVOS). Después: tools/actualizar-siril.sh --seguir" >&2
      exit 1
    elif g diff --cached --quiet && g diff --quiet; then g cherry-pick --skip; echo "$n: sobra" | tee -a "$O/informe"
    else cat "$O/pick.log" >&2; exit 1; fi
    sed -i 1d "$O/pendientes"
  done
  echo "Todos los parches encajan. Falta: tools/actualizar-siril.sh --aplicar"
}

quitar() {
  local c
  [[ -f $O/pendientes && ! -s $O/pendientes ]] || falla "falta terminar: tools/actualizar-siril.sh --seguir"
  c=$(g log --format='%H %s' base-nueva..despues | awk -v n="$1" '$2 == n { print $1 }')
  [[ -n $c ]] || falla "no hay ningún parche «$1»"
  g rebase -q --onto "$c^" "$c" despues || { g rebase --abort; falla "otro parche depende de $1"; }
  echo "$1: sobra" | tee -a "$O/informe"
}

aplicar() {
  local c n nuevo
  [[ -f $O/pendientes && ! -s $O/pendientes ]] || falla "falta terminar: tools/actualizar-siril.sh --seguir"
  [[ -z $(git -C "$ROOT" status --porcelain -- siril native/patches) ]] || falla "hay cambios sin guardar en siril/ o native/patches/"
  nuevo=$(git -C "$O/nuevo" rev-parse HEAD)
  rm -rf "$O/parches"; mkdir "$O/parches"
  for c in $(g rev-list --reverse base-nueva..despues); do
    n=$(g log -1 --format=%s "$c")
    [[ -f $P/$n ]] || falla "el commit «$n» no se llama como ningún parche"
    # la explicación del parche de antes (hasta el primer «--- a/») y el cambio, en el mismo formato
    { sed '/^--- a\//,$d' "$P/$n"; g diff --no-color --no-ext-diff --no-renames "$c^" "$c" | sed -E '/^(diff --git|index|(new|deleted) file mode) /d'; } > "$O/parches/$n"
  done
  # contraprueba: los parches nuevos, uno detrás de otro como al compilar, dan la mezcla
  rm -rf "$O/prueba"; mkdir "$O/prueba"
  g archive base-nueva | tar -C "$O/prueba" -xf -
  for n in "$O"/parches/*.patch; do patch -d "$O/prueba" -p1 --forward --fuzz=0 --quiet --no-backup-if-mismatch < "$n" || falla "$(basename "$n") no aplica"; done
  export GIT_INDEX_FILE="$O/indice"; rm -f "$GIT_INDEX_FILE"
  git --git-dir="$M/.git" --work-tree="$O/prueba" -c core.autocrlf=false add -A -f "$O/prueba"
  c=$(g write-tree); unset GIT_INDEX_FILE
  [[ $c == $(g rev-parse 'despues^{tree}') ]] || falla "los parches no dan la mezcla: git -C $M diff $c despues"

  git -C "$ROOT/siril" fetch -q --depth 1 origin "$nuevo"
  git -C "$ROOT/siril" checkout -q "$nuevo"
  git -C "$ROOT/siril" submodule --quiet update --init --depth 1 $INTERNOS
  rm -f "$P"/[0-9]*.patch
  cp "$O"/parches/*.patch "$P/"
  echo "siril/ en ${nuevo:0:7}, con $(ls "$P"/[0-9]*.patch | wc -l) parches. Sobran: $(sed -n 's/: sobra$//p' "$O/informe" | tr '\n' ' ')"
  echo "Falta compilar y probar: docs/actualizar-siril.md"
}

case "${1:-}" in
  --seguir) seguir ;;
  --quitar) quitar "${2:?falta el nombre del parche}" ;;
  --aplicar) aplicar ;;
  -*) sed -n '2,12p' "$0"; exit 2 ;;
  *) empezar "${1:-master}" ;;
esac
