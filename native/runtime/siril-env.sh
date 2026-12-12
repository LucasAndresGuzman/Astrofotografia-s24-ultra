# siril-env.sh — entorno de ejecución de siril-cli fuera de una distribución Linux.
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Uso (mksh de Android, bash):  . ./siril-env.sh /ruta/del/paquete [/ruta/de/datos]
# En shells que no pasan argumentos a "." (dash): SIRIL_PKG=... [SIRIL_DATA=...] . ./siril-env.sh
#
#   paquete: carpeta con usr/bin/siril-cli, usr/share/siril y etc/fonts (lo que genera C4).
#   datos:   carpeta escribible para configuración, caché y temporales
#            (por defecto <paquete>/datos).
#
# Por qué cada variable (ver docs/notas/c3-ejecucion.md):
#   APPDIR           con -Drelocatable-bundle=yes y __linux__ (Android lo define), Siril busca
#                    sus datos en $APPDIR/usr/share/siril y las traducciones en
#                    $APPDIR/usr/share/locale. Sin APPDIR no encuentra catálogos ni scripts.
#   HOME, XDG_*      glib deriva de ellas la configuración (siril.config), los repositorios de
#                    scripts/SPCC y la carpeta inicial. En Android HOME suele ser "/" (no escribible).
#   XDG_DATA_DIRS    sin ella glib y fontconfig usan /usr/local/share:/usr/share (en C4b,
#                    fontconfig buscaba fuentes allí por <dir prefix="xdg">); así solo el paquete.
#   TMPDIR           g_get_tmp_dir() lo usa para la carpeta de intercambio (swap_dir, undo) y
#                    para wavelets; sin él glib cae en /tmp, que en Android no existe.
#   FONTCONFIG_FILE  el fonts.conf compilado apunta a la ruta del prefijo de la nube; el del
#                    paquete busca en /system/fonts y guarda la caché en $XDG_CACHE_HOME.

SIRIL_PKG=${SIRIL_PKG:-${1:-$(pwd)}}
SIRIL_DATA=${SIRIL_DATA:-${2:-$SIRIL_PKG/datos}}

export APPDIR="$SIRIL_PKG"
export HOME="$SIRIL_DATA/home"
export XDG_CONFIG_HOME="$SIRIL_DATA/config"
export XDG_DATA_HOME="$SIRIL_DATA/share"
export XDG_DATA_DIRS="$SIRIL_PKG/usr/share"
export XDG_CACHE_HOME="$SIRIL_DATA/cache"
export XDG_STATE_HOME="$SIRIL_DATA/state"
export TMPDIR="$SIRIL_DATA/tmp"
if [ -f "$SIRIL_PKG/etc/fonts/fonts.conf" ]; then
	export FONTCONFIG_FILE="$SIRIL_PKG/etc/fonts/fonts.conf"
fi
# Sin bus de sesión no hace falta nada: sin $DISPLAY GLib no intenta dbus-launch y
# GApplication (NON_UNIQUE) sigue como aplicación local.
export PATH="$SIRIL_PKG/usr/bin:$PATH"

mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME" "$TMPDIR"

# Tuberías para el modo -p (core/pipe.c usa /tmp por defecto; aquí se pasan con -r/-w).
SIRIL_PIPE_IN="$TMPDIR/siril_command.in"
SIRIL_PIPE_OUT="$TMPDIR/siril_command.out"
export SIRIL_PIPE_IN SIRIL_PIPE_OUT
