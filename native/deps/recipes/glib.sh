# GLib 2.x: glib, gobject, gio (+ gio-unix). Base de todo Siril.
VERSION=2.82.5
URL="https://download.gnome.org/sources/glib/2.82/glib-$VERSION.tar.xz"
# Suma oficial publicada en glib-2.82.5.sha256sum de download.gnome.org
SHA256=05c2031f9bdf6b5aba7a06ca84f0b4aced28b19bf1b50c6ab25cc675277cbc3f
BUILD=meson
DEPENDS=(libffi pcre2 proxy-libintl)
ARGS=(-Dtests=false -Dinstalled_tests=false -Dintrospection=disabled
      -Dnls=disabled -Dselinux=disabled -Dxattr=false -Dlibmount=disabled
      -Dman-pages=disabled -Ddocumentation=false -Dsysprof=disabled
      -Ddtrace=disabled -Dsystemtap=disabled -Dlibelf=disabled
      -Dglib_debug=disabled -Dwrap_mode=nofallback)
TEST_PKG="gio-unix-2.0 gobject-2.0"
TEST_C='#include <gio/gio.h>
#include <gio/gunixinputstream.h>
int main(void){
  GRegex *r = g_regex_new("M[0-9]+", 0, 0, NULL);
  gboolean ok = g_regex_match_simple("M[0-9]+", "M42", 0, 0);
  GFile *f = g_file_new_for_path("/sdcard/Pictures");
  GObject *o = g_object_new(G_TYPE_OBJECT, NULL);
  g_object_unref(o); g_object_unref(f); g_regex_unref(r);
  return ok ? 0 : 1; }'
