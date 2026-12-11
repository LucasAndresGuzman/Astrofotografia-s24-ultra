#!/usr/bin/env bash
# Compila dependencias para Android con el NDK, desde recetas en native/deps/recipes/.
#
#   native/deps/build-deps.sh [opciones] receta...
#     -f, --force   recompila aunque ya esté instalada (solo las nombradas)
#     -l, --list    lista recetas y su estado
#     -j N          trabajos en paralelo (por defecto: nproc)
#
# Cada receta es un archivo bash que define:
#   VERSION, URL, SHA256          origen y suma de verificación, o bien:
#   GIT_URL, GIT_REF, GIT_COMMIT  repositorio git, etiqueta (o el propio commit) y commit
#                                 completo de 40 caracteres, que se verifica
#   BUILD=autotools|cmake|meson   sistema de compilación
#   DEPENDS=(...)                 otras recetas que se compilan antes
#   ARGS=(...)                    argumentos extra para configure / cmake / meson
#   SRCDIR                        carpeta dentro del tarball (por defecto nombre-VERSION)
#   TEST_PKG, TEST_C, TEST_LIBS   opcional: programa C que se enlaza contra el paquete
#                                 (TEST_LIBS: bibliotecas o flags extra al enlazar)
#   y funciones opcionales: recipe_patch (en el código fuente), recipe_post (tras instalar).
#
# Directorios:
#   native/deps/cache/             tarballs descargados (verificados con SHA-256)
#   native/deps/src/               código fuente extraído
#   build/deps/<abi>/<receta>/     compilación y registros
#   native/deps/prefix/<abi>/      instalación (include, lib, lib/pkgconfig)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEPS="$ROOT/native/deps"
source "$ROOT/tools/android-env.sh"

ABI=arm64-v8a
TRIPLE=aarch64-linux-android
CACHE="$DEPS/cache"; SRC="$DEPS/src"
WORK="$ROOT/build/deps/$ABI"
PREFIX="$DEPS/prefix/$ABI"
STAMPS="$PREFIX/.stamps"
JOBS="$(nproc)"
CMAKE="$ANDROID_HOME/cmake/3.31.6/bin/cmake"
TC="$ANDROID_TOOLCHAIN/bin"

FORCE=0; LIST=0; WANT=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -f|--force) FORCE=1 ;;
    -l|--list) LIST=1 ;;
    -j) JOBS="$2"; shift ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    -*) echo "opción desconocida: $1" >&2; exit 2 ;;
    *) WANT+=("$1") ;;
  esac
  shift
done

mkdir -p "$CACHE" "$SRC" "$WORK" "$PREFIX" "$STAMPS"

# --- entorno de compilación cruzada --------------------------------------
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig:$PREFIX/share/pkgconfig"
export PKG_CONFIG_PATH=""
export PKG_CONFIG_SYSROOT_DIR=""
CFLAGS_BASE="-O2 -fPIC"
LDFLAGS_BASE="-Wl,-z,max-page-size=16384"

# Tercer cross-file de Meson: le dice a pkg-config dónde está el prefijo.
MESON_PREFIX_INI="$WORK/prefix.ini"
cat > "$MESON_PREFIX_INI" <<INI
[constants]
pfx = '$PREFIX'

[built-in options]
# Todo el prefijo es estático: que dependency() use "pkg-config --static" (Libs.private).
prefer_static = true
c_args = common_args + ['-I' + pfx / 'include']
cpp_args = common_args + ['-I' + pfx / 'include']
c_link_args = common_link_args + ['-L' + pfx / 'lib']
cpp_link_args = common_link_args + ['-L' + pfx / 'lib', '-static-libstdc++']

[properties]
pkg_config_libdir = [pfx / 'lib/pkgconfig', pfx / 'share/pkgconfig']
INI

# zlib viene con Android (libz.so del NDK, API estable) pero sin .pc: se describe aquí
# para que los .pc que la piden (libpng16, libtiff-4...) se resuelvan.
ZLIB_H="$ANDROID_TOOLCHAIN/sysroot/usr/include/zlib.h"
mkdir -p "$PREFIX/lib/pkgconfig"
cat > "$PREFIX/lib/pkgconfig/zlib.pc" <<PC
Name: zlib
Description: zlib del sistema Android (NDK)
Version: $(sed -n 's/^#define ZLIB_VERSION "\(.*\)"/\1/p' "$ZLIB_H")
Libs: -lz
Cflags:
PC

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

load_recipe() {  # carga la receta $1 en un entorno limpio
  local f="$DEPS/recipes/$1.sh"
  [[ -f $f ]] || die "no existe la receta '$1' ($f)"
  unset VERSION URL SHA256 GIT_URL GIT_REF GIT_COMMIT BUILD SRCDIR TEST_PKG TEST_C TEST_LIBS
  DEPENDS=(); ARGS=()
  unset -f recipe_patch recipe_post 2>/dev/null || true
  # shellcheck source=/dev/null
  source "$f"
  : "${VERSION:?$1: falta VERSION}"
  if [[ -n ${GIT_URL:-} ]]; then
    : "${GIT_REF:?$1: falta GIT_REF}" "${GIT_COMMIT:?$1: falta GIT_COMMIT}"
    [[ ${#GIT_COMMIT} -eq 40 ]] || die "$1: GIT_COMMIT debe ser el hash completo (40 caracteres)"
  else
    : "${URL:?$1: falta URL}" "${SHA256:?$1: falta SHA256}"
  fi
  BUILD="${BUILD:-autotools}"
  SRCDIR="${SRCDIR:-$1-$VERSION}"
  RECIPE_HASH="$(cat "$f" | sha256sum | cut -c1-12)"
}

stamp_of() { echo "$STAMPS/$1-$VERSION-$RECIPE_HASH"; }

fetch_git() {  # trae solo GIT_REF (etiqueta o commit) y verifica el commit
  local name="$1" repo="$CACHE/$name-$VERSION.git"
  if [[ ! -d $repo ]]; then
    log "$name: trayendo $GIT_URL ($GIT_REF)"
    rm -rf "$repo.part"; git init -q --bare "$repo.part"
    git -C "$repo.part" fetch -q --depth 1 "$GIT_URL" "$GIT_REF"
    git -C "$repo.part" update-ref refs/heads/receta "$(git -C "$repo.part" rev-parse "FETCH_HEAD^{commit}")"
    mv "$repo.part" "$repo"
  fi
  local got; got="$(git -C "$repo" rev-parse "refs/heads/receta^{commit}")"
  if [[ $got != "$GIT_COMMIT" ]]; then
    rm -rf "$repo"
    die "$name: $GIT_REF apunta a $got, se esperaba $GIT_COMMIT; clon borrado"
  fi
}

fetch() {  # descarga a la caché y verifica la suma
  [[ -n ${GIT_URL:-} ]] && { fetch_git "$1"; return; }
  local name="$1" file="$CACHE/$(basename "$URL")"
  if [[ ! -f $file ]]; then
    log "$name: descargando $URL"
    curl -fsSL --retry 4 --retry-delay 3 -o "$file.part" "$URL"
    mv "$file.part" "$file"
  fi
  local got; got="$(sha256sum "$file" | cut -d' ' -f1)"
  if [[ $got != "$SHA256" ]]; then
    rm -f "$file"
    die "$name: suma SHA-256 incorrecta (esperada $SHA256, obtenida $got); descarga borrada"
  fi
  ARCHIVE="$file"
}

extract() {  # extrae limpio y aplica parches
  local name="$1"
  rm -rf "$SRC/$SRCDIR"
  if [[ -n ${GIT_URL:-} ]]; then
    mkdir -p "$SRC/$SRCDIR"
    git -C "$CACHE/$name-$VERSION.git" archive "$GIT_COMMIT" | tar -x -C "$SRC/$SRCDIR"
  else
    tar -xf "$ARCHIVE" -C "$SRC"
  fi
  [[ -d $SRC/$SRCDIR ]] || die "$name: el tarball no contiene $SRCDIR"
  local p
  for p in "$DEPS/patches/$name"/*.patch; do
    [[ -f $p ]] || continue
    log "$name: parche $(basename "$p")"
    patch -d "$SRC/$SRCDIR" -p1 --forward < "$p"
  done
  if declare -F recipe_patch >/dev/null; then (cd "$SRC/$SRCDIR" && recipe_patch); fi
}

build_autotools() {
  local s="$1" b="$2"
  ( cd "$b"
    CC="$TC/$TRIPLE$ANDROID_API-clang" CXX="$TC/$TRIPLE$ANDROID_API-clang++" \
    AR="$TC/llvm-ar" RANLIB="$TC/llvm-ranlib" STRIP="$TC/llvm-strip" NM="$TC/llvm-nm" \
    CFLAGS="$CFLAGS_BASE" CXXFLAGS="$CFLAGS_BASE" \
    CPPFLAGS="-I$PREFIX/include" LDFLAGS="-L$PREFIX/lib $LDFLAGS_BASE" \
    "$s/configure" --host="$TRIPLE" --prefix="$PREFIX" \
      --enable-static --disable-shared "${ARGS[@]}" &&
    make -j"$JOBS" &&
    make install )
}

build_cmake() {
  local s="$1" b="$2"
  "$CMAKE" -S "$s" -B "$b" -G Ninja \
    -DCMAKE_TOOLCHAIN_FILE="$ANDROID_NDK_HOME/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="$ABI" -DANDROID_PLATFORM="android-$ANDROID_API" \
    -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$PREFIX" -DCMAKE_INSTALL_LIBDIR=lib \
    -DCMAKE_PREFIX_PATH="$PREFIX" -DCMAKE_FIND_ROOT_PATH="$PREFIX" \
    -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
    "${ARGS[@]}" || return 1
  "$CMAKE" --build "$b" -j "$JOBS" || return 1
  "$CMAKE" --install "$b" || return 1
}

build_meson() {
  local s="$1" b="$2"
  meson setup "$b" "$s" \
    --cross-file "$ROOT/native/cross/ndk-r27d.ini" \
    --cross-file "$ROOT/native/cross/android-arm64-v8a.ini" \
    --cross-file "$MESON_PREFIX_INI" \
    --prefix="$PREFIX" --libdir=lib --buildtype=release \
    --default-library=static "${ARGS[@]}" || return 1
  ninja -C "$b" -j "$JOBS" || return 1
  ninja -C "$b" install || return 1
}

verify() {  # comprueba que lo instalado es ARM64 y, si hay TEST_C, que enlaza
  local name="$1" stamp="$2" a bad=0
  while read -r a; do
    # en un .a basta con mirar el primer objeto
    # sin tubería a grep -q: con pipefail, el SIGPIPE daría un falso fallo
    local h; h="$("$TC/llvm-readelf" -h "$a" 2>/dev/null || true)"
    if ! grep -q "Machine:.*AArch64" <<<"$h" || grep "Machine:" <<<"$h" | grep -vq AArch64; then
      echo "  no es AArch64: $a"; bad=1
    fi
  done < <(find "$PREFIX/lib" -maxdepth 1 \( -name '*.a' -o -name '*.so' \) -newer "$STAMPS/.inicio")
  [[ $bad -eq 0 ]] || die "$name: hay bibliotecas que no son ARM64"
  if [[ -n ${TEST_C:-} ]]; then
    local t="$WORK/$name/prueba"
    printf '%s\n' "$TEST_C" > "$t.c"
    # shellcheck disable=SC2046
    "$TC/$TRIPLE$ANDROID_API-clang" -fPIE -pie "$t.c" -o "$t" $LDFLAGS_BASE \
      $(pkg-config --cflags --static "${TEST_PKG:-$name}") \
      $(pkg-config --libs --static "${TEST_PKG:-$name}") ${TEST_LIBS:-} \
      || die "$name: el programa de prueba no enlaza"
    grep -q "Machine:.*AArch64" <<<"$("$TC/llvm-readelf" -h "$t")" || die "$name: la prueba no es ARM64"
    echo "  prueba de enlace: ok ($(pkg-config --modversion "${TEST_PKG:-$name}"))"
  fi
}

declare -A DONE=()
build_one() {
  local name="$1" force="$2"
  [[ -n ${DONE[$name]:-} ]] && return
  load_recipe "$name"
  local deps=("${DEPENDS[@]}") d
  for d in "${deps[@]}"; do build_one "$d" 0; done
  load_recipe "$name"          # recargar: las dependencias pisaron las variables
  local stamp; stamp="$(stamp_of "$name")"
  if [[ -f $stamp && $force -eq 0 ]]; then
    log "$name $VERSION: ya instalada"
    DONE[$name]=1; return
  fi
  local b="$WORK/$name" logf="$WORK/$name.log" t0=$SECONDS
  log "$name $VERSION ($BUILD)"
  fetch "$name"
  extract "$name"
  rm -rf "$b"; mkdir -p "$b"
  rm -f "$STAMPS/$name"-*
  touch "$STAMPS/.inicio"; sleep 1
  # Ojo: dentro de la condición de un "if", bash ignora set -e; por eso cada paso de
  # build_* comprueba su error explícitamente (|| return 1 / &&).
  if ! { "build_$BUILD" "$SRC/$SRCDIR" "$b" &&
         { ! declare -F recipe_post >/dev/null || recipe_post; }; } >"$logf" 2>&1; then
    tail -40 "$logf"
    die "$name: falló la compilación (registro completo: $logf)"
  fi
  verify "$name" "$stamp"
  touch "$stamp"
  log "$name $VERSION: instalada en $((SECONDS - t0)) s"
  DONE[$name]=1
}

if [[ $LIST -eq 1 ]]; then
  for f in "$DEPS"/recipes/*.sh; do
    n="$(basename "$f" .sh)"; load_recipe "$n"
    if [[ -f $(stamp_of "$n") ]]; then e="instalada"; else e="-"; fi
    printf '%-16s %-16s %-9s %s\n' "$n" "$VERSION" "$BUILD" "$e"
  done
  exit 0
fi

[[ ${#WANT[@]} -gt 0 ]] || die "indicá al menos una receta (o --list)"
for n in "${WANT[@]}"; do build_one "$n" "$FORCE"; done
log "prefijo: $PREFIX"
