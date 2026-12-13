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
      -Dglib_debug=disabled -Dwrap_mode=nofallback
      -Dprefer_static=false)
# prefer_static=false solo aquí: con él activo (prefix.ini), dependency('intl') busca
# libintl.a únicamente en las carpetas propias del compilador y no la encuentra en el prefijo
# (falla en wasm32, y en Android desde que prefix.ini lo activa). Sin él, Meson prueba -lintl
# con las -L del prefijo. Como el prefijo solo tiene .a y las dependencias de glib (libffi,
# pcre2, zlib, intl) no arrastran otras, el enlace no cambia.
TEST_PKG="gio-unix-2.0 gobject-2.0"
# Prueba: GRegex (pcre2), un hilo real, una señal con el marshaller genérico (llama a la
# función a través de libffi), escribir y leer un archivo con GIO y el formato de gsize
# (en wasm32 gsize debe ser el mismo tipo que size_t). También las funciones de GLib que llaman
# a un GDestroyNotify o GWeakNotify por dentro (*_free_full, weak pointers): en wasm fallaban
# si la firma no coincide exactamente (parche wasm32/glib/0004, W6). Y g_get_num_processors,
# que en wasm no enlazaba (parche 0005, W7), y una señal con manejador de clase (vfunc sin
# user_data: en wasm abortaba, parche 0006, W7).
TEST_C='#include <gio/gio.h>
#include <gio/gunixinputstream.h>
#include <string.h>
static gpointer hilo(gpointer d){ return GINT_TO_POINTER(GPOINTER_TO_INT(d) + 1); }
static gint suma(GObject *o, gint a, gint b, gpointer d){ (void)o; (void)d; return a + b; }
typedef struct { GObject p; } Prueba;
typedef struct { GObjectClass p; gint (*doble)(Prueba *o, gint a); } PruebaClass;
static GType prueba_get_type(void);
G_DEFINE_TYPE(Prueba, prueba, G_TYPE_OBJECT)
static gint prueba_doble(Prueba *o, gint a){ (void)o; return 2 * a; }
static void prueba_init(Prueba *o){ (void)o; }
static void prueba_class_init(PruebaClass *c){ c->doble = prueba_doble;
  g_signal_new("doble", prueba_get_type(), G_SIGNAL_RUN_LAST, G_STRUCT_OFFSET(PruebaClass, doble),
               NULL, NULL, NULL, G_TYPE_INT, 1, G_TYPE_INT); }
int main(void){
  gboolean ok = g_regex_match_simple("M[0-9]+", "M42", 0, 0);
  GThread *t = g_thread_new("prueba", hilo, GINT_TO_POINTER(41));
  ok = ok && GPOINTER_TO_INT(g_thread_join(t)) == 42;
  GObject *o = g_object_new(G_TYPE_OBJECT, NULL);
  guint id = g_signal_new("suma", G_TYPE_OBJECT, G_SIGNAL_RUN_LAST, 0, NULL, NULL, NULL,
                          G_TYPE_INT, 2, G_TYPE_INT, G_TYPE_INT);
  g_signal_connect(o, "suma", G_CALLBACK(suma), NULL);
  gint r = 0; g_signal_emit(o, id, 0, 2, 3, &r); ok = ok && r == 5;
  GError *e = NULL; gchar *c = NULL; gsize n = 0;
  ok = ok && g_file_set_contents("w4-prueba.txt", "hola", -1, &e);
  GFile *f = g_file_new_for_path("w4-prueba.txt");
  ok = ok && g_file_load_contents(f, NULL, &c, &n, NULL, &e) && n == 4 && !memcmp(c, "hola", 4);
  g_file_delete(f, NULL, NULL);
  gchar *s = g_strdup_printf("%" G_GSIZE_FORMAT, (gsize)sizeof(size_t));
  ok = ok && sizeof(gsize) == sizeof(size_t) && s[0] != 0;
  g_free(s); g_free(c); g_object_unref(f);
  GList *l = g_list_append(g_list_append(NULL, g_strdup("a")), g_strdup("b"));
  g_list_free_full(l, g_free);
  GSList *sl = g_slist_prepend(NULL, g_strdup("c")); g_slist_free_full(sl, g_free);
  GQueue *q = g_queue_new(); g_queue_push_tail(q, g_strdup("d")); g_queue_free_full(q, g_free);
  gpointer debil = o; g_object_add_weak_pointer(o, &debil);
  g_object_unref(o); ok = ok && debil == NULL && g_get_num_processors() >= 1;
  Prueba *pr = g_object_new(prueba_get_type(), NULL); r = 0;
  g_signal_emit_by_name(pr, "doble", 21, &r); ok = ok && r == 42; g_object_unref(pr);
  return ok ? 0 : 1; }'
