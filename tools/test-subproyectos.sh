#!/usr/bin/env bash
# Compila por separado, para Android, los subproyectos que Siril trae en siril/subprojects
# y que usará como respaldo (wcslib, ...), y enlaza un programa de prueba con cada uno.
# Requiere el prefijo de dependencias (native/deps/build-deps.sh) y su prefix.ini.
#   tools/test-subproyectos.sh [subproyecto...]   (por defecto: todos los conocidos)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/tools/android-env.sh"
ABI=arm64-v8a
PREFIX="$ROOT/native/deps/prefix/$ABI"
INI="$ROOT/build/deps/$ABI/prefix.ini"
OUT="$ROOT/build/subproyectos/$ABI"
TC="$ANDROID_TOOLCHAIN/bin"
CC="$TC/aarch64-linux-android$ANDROID_API-clang"
[[ -f $INI ]] || { echo "falta $INI: ejecutá antes native/deps/build-deps.sh" >&2; exit 1; }
export PKG_CONFIG_LIBDIR="$PREFIX/lib/pkgconfig"

# subproyecto -> "biblioteca|paquetes pkg-config extra|programa C"
declare -A PRUEBA=(
  [kplot]='libkplot.a|cairo|#include <sys/types.h>
#include <cairo.h>
#include "kplot.h"
int main(void){ struct kpair p[50];
  for (int i = 0; i < 50; i++) { p[i].x = i; p[i].y = i * 0.5; }
  struct kdata *d = kdata_array_alloc(p, 50);
  struct kplot *k = kplot_alloc(NULL);
  if (!d || !k || !kplot_attach_data(k, d, KPLOT_POINTS, NULL)) return 1;
  cairo_surface_t *s = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, 320, 200);
  cairo_t *cr = cairo_create(s);
  kplot_draw(k, 320, 200, cr, NULL);
  cairo_destroy(cr); cairo_surface_destroy(s); kplot_free(k); kdata_destroy(d);
  return 0; }'
  [wcslib]='libwcslib.a|cfitsio|#include <string.h>
#include <wcs.h>
#include <wcsfix.h>
int main(void){ struct wcsprm w = {0}; w.flag = -1;
  if (wcsini(1, 2, &w)) return 1;
  w.crpix[0] = 100; w.crpix[1] = 100; w.cdelt[0] = -0.001; w.cdelt[1] = 0.001;
  w.crval[0] = 83.82; w.crval[1] = -5.39;            /* M42 */
  strcpy(w.ctype[0], "RA---TAN"); strcpy(w.ctype[1], "DEC--TAN");
  if (wcsset(&w)) return 2;
  double pix[2] = {100, 100}, img[2], phi, theta, world[2]; int stat;
  if (wcsp2s(&w, 1, 2, pix, img, &phi, &theta, world, &stat)) return 3;
  wcsfree(&w);
  return (world[0] > 83.81 && world[0] < 83.83) ? 0 : 4; }'
)
LISTA=("$@"); [[ ${#LISTA[@]} -gt 0 ]] || LISTA=("${!PRUEBA[@]}")
fallos=0
for sp in "${LISTA[@]}"; do
  IFS='|' read -r lib pkgs prog <<<"${PRUEBA[$sp]}"
  prog="${PRUEBA[$sp]#*|*|}"
  b="$OUT/$sp"; rm -rf "$b"; mkdir -p "$OUT"
  echo "== $sp"
  if ! { meson setup "$b" "$ROOT/siril/subprojects/$sp" --buildtype=release --default-library=static \
           --cross-file "$ROOT/native/cross/ndk-r27d.ini" \
           --cross-file "$ROOT/native/cross/android-arm64-v8a.ini" \
           --cross-file "$INI" && ninja -C "$b"; } >"$b.log" 2>&1; then
    tail -20 "$b.log"; echo "  FALLA compilación ($b.log)"; fallos=$((fallos+1)); continue
  fi
  a="$(find "$b" -name "$lib" | head -1)"
  h="$("$TC/llvm-readelf" -h "$a")"
  grep -q "Machine:.*AArch64" <<<"$h" && echo "  ok   $lib es AArch64 ($("$TC/llvm-ar" t "$a" | wc -l) objetos)" \
    || { echo "  FALLA $lib no es AArch64"; fallos=$((fallos+1)); continue; }
  printf '%s\n' "$prog" > "$b/prueba.c"
  # shellcheck disable=SC2046
  if "$CC" -fPIE -pie -Wl,-z,max-page-size=16384 -I"$ROOT/siril/subprojects/$sp" \
       "$b/prueba.c" -o "$b/prueba" "$a" \
       ${pkgs:+$(pkg-config --cflags --libs --static $pkgs)} -lm >>"$b.log" 2>&1; then
    echo "  ok   programa de prueba enlaza"
  else
    tail -10 "$b.log"; echo "  FALLA enlace"; fallos=$((fallos+1))
  fi
done
[[ $fallos -eq 0 ]] && echo "Subproyectos OK" || { echo "$fallos fallos"; exit 1; }
