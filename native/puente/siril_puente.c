/*
 * siril_puente.c — motor de Siril controlado por comandos, sin interfaz (ver siril_puente.h).
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Sustituye a main-cli.c: hace el mismo arranque que siril-cli (siril_app_activate) pero,
 * en vez de leer un script o tuberías, ejecuta las líneas que llegan por
 * siril_puente_enviar() en un hilo propio, como execute_script() lo hace con un archivo.
 * El registro y el progreso se recogen poniendo funciones propias en gui_iface (la tabla
 * de funciones de interfaz de Siril), sin parches a Siril.
 */
#ifdef HAVE_CONFIG_H
#include <config.h>
#endif

#include <locale.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>

#include <gsl/gsl_errno.h>

#include "algos/siril_random.h"
#include "core/command.h"
#include "core/command_line_processor.h"
#include "core/gui_iface.h"
#include "core/icc_profile.h"
#include "core/initfile.h"
#include "core/OS_utils.h"
#include "core/processing.h"
#include "core/processing_thread.h"
#include "core/proto.h"
#include "core/settings.h"
#include "core/siril.h"
#include "core/siril_app_dirs.h"
#include "core/siril_language.h"
#include "core/siril_log.h"
#include "core/siril_networking.h"
#include "filters/fft.h"
#include "io/conversion.h"
#include "io/sequence.h"

#include "siril_puente.h"

#ifdef PUENTE_OPFS
#include <emscripten/wasmfs.h>
#endif
#ifdef __EMSCRIPTEN__
#include <emscripten/heap.h>
#include <malloc.h>
#endif

/* Globales que main-cli.c define en siril-cli */
cominfo com;
fits *gfit = NULL;

int check_command_mode(void); /* command_line_processor.c, sin declaración pública */

/* ── Eventos ─────────────────────────────────────────────────────────────── */

static GMutex ev_mutex;
static GString *eventos = NULL;     /* líneas JSON pendientes */
static double ultimo_progreso = -10;
static gint64 ultimo_progreso_t = 0;

static void json_texto(GString *s, const char *t) {
	g_string_append_c(s, '"');
	for (const unsigned char *p = (const unsigned char *) (t ? t : ""); *p; p++) {
		switch (*p) {
		case '"': g_string_append(s, "\\\""); break;
		case '\\': g_string_append(s, "\\\\"); break;
		case '\n': g_string_append(s, "\\n"); break;
		case '\r': g_string_append(s, "\\r"); break;
		case '\t': g_string_append(s, "\\t"); break;
		default:
			if (*p < 0x20) g_string_append_printf(s, "\\u%04x", *p);
			else g_string_append_c(s, (char) *p);
		}
	}
	g_string_append_c(s, '"');
}

/* Añade un evento ya formado (sin salto de línea final) */
static void evento(GString *e) {
	g_mutex_lock(&ev_mutex);
	if (!eventos) eventos = g_string_new(NULL);
	g_string_append_len(eventos, e->str, e->len);
	g_string_append_c(eventos, '\n');
	g_mutex_unlock(&ev_mutex);
	g_string_free(e, TRUE);
}

static void puente_log(const char *msg, const char *color) {
	if (!msg || !strcmp(msg, "\n")) return;
	GString *e = g_string_new("{\"tipo\":\"registro\",\"texto\":");
	gsize n = strlen(msg);
	gchar *t = g_strndup(msg, (n && msg[n - 1] == '\n') ? n - 1 : n);
	json_texto(e, t);
	g_free(t);
	if (color) { g_string_append(e, ",\"color\":"); json_texto(e, color); }
	g_string_append_c(e, '}');
	evento(e);
}

static void puente_progreso(double fraccion, const char *msg) {
	/* Siril avisa del progreso de cada toma o incluso de cada fila: como mucho un evento cada
	 * 100 ms salvo que cambie el texto, empiece (0) o termine (1). */
	if (isnan(fraccion)) fraccion = -1;   /* "nan" rompería el JSON */
	gint64 ahora = g_get_monotonic_time();
	gboolean texto = msg && msg[0];
	if (fraccion == PROGRESS_NONE && !texto) return;
	if (!texto && fraccion != PROGRESS_RESET && fraccion != PROGRESS_DONE &&
			ahora - ultimo_progreso_t < 100000 && fabs(fraccion - ultimo_progreso) < 0.25)
		return;
	ultimo_progreso_t = ahora;
	if (fraccion != PROGRESS_NONE) ultimo_progreso = fraccion;
	GString *e = g_string_new("{\"tipo\":\"progreso\",\"fraccion\":");
	if (fraccion >= 0.0) g_string_append_printf(e, "%.4f", fraccion > 1.0 ? 1.0 : fraccion);
	else g_string_append(e, "-1");
	if (texto) { g_string_append(e, ",\"texto\":"); json_texto(e, msg); }
	g_string_append_c(e, '}');
	evento(e);
}

static void evento_comando(int id, const char *linea, const char *estado, gint64 us) {
	GString *e = g_string_new(NULL);
	g_string_printf(e, "{\"tipo\":\"comando\",\"id\":%d,\"linea\":", id);
	json_texto(e, linea);
	g_string_append(e, ",\"estado\":");
	json_texto(e, estado);
	if (us >= 0) g_string_append_printf(e, ",\"ms\":%" G_GINT64_FORMAT, us / 1000);
	g_string_append_c(e, '}');
	evento(e);
}

/* ── Hilo del motor ──────────────────────────────────────────────────────── */

typedef struct { int id; gchar *linea; } orden;

static GAsyncQueue *cola = NULL;
static gint siguiente_id = 0;
static gint pendientes = 0;          /* en cola + en marcha */
static gchar *carpeta_inicial = NULL;

/* El mismo arranque que siril_app_activate() de main-cli.c, sin script ni tuberías */
static void arrancar_siril(void) {
	gfit = calloc(1, sizeof(fits));   /* main() de main-cli.c */
	initialize_siril_directories();
	setlocale(LC_ALL, "");
	setlocale(LC_NUMERIC, "C");

	com.script = TRUE;
	com.headless = TRUE;
	siril_initialize_rng();

	gsl_set_error_handler_off();
	com.star_is_seqdata = FALSE;
	com.stars = NULL;
	com.tilt = NULL;
	com.uniq = NULL;
	com.kernel = NULL;
	com.kernelsize = 0;
	com.kernelchannels = 0;
	memset(&com.selection, 0, sizeof(rectangle));
	memset(com.layers_hist, 0, sizeof(com.layers_hist));
	initialize_default_settings();
	processing_system_init();
	siril_fftw_init_threads();   /* parche 0020 */

	initialize_sequence(&com.seq, TRUE);
	if (checkinitfile())
		siril_log_error("No se pudo leer ni crear el archivo de configuración\n");
	if (com.pref.lang)
		language_init(com.pref.lang);
	set_online_status(FALSE);   /* sin red: ni catálogos remotos ni actualizaciones */

	gchar *version = get_siril_version_string();
	siril_log_message(_("Welcome to %s - CLI\n"), version);

	gchar *formatos = initialize_converters();
	const gchar *dir = carpeta_inicial ? carpeta_inicial : siril_get_startup_dir();
	siril_change_dir(dir, NULL);
	g_free(com.pref.wd);
	com.pref.wd = g_strdup(dir);

	init_num_procs();
	log_num_procs();
	siril_log_message(_("Supported file types: %s\n"), formatos);
	g_free(formatos);
	initialize_profiles_and_transforms();

	GString *e = g_string_new("{\"tipo\":\"listo\",\"version\":");
	json_texto(e, version);
	g_string_append_c(e, '}');
	evento(e);
	g_free(version);
}

/* Una línea, como la ejecuta execute_script(); devuelve 0 si fue bien */
static int ejecutar_linea(gchar *linea) {
	int wordnb, retval;
	g_strstrip(linea);
	if (linea[0] == '\0' || linea[0] == '#')
		return 0;
	parse_line(linea, strlen(linea), &wordnb);
	if (check_command_mode()) {
		memset(word, 0, sizeof word);
		return 1;
	}
	retval = execute_command(wordnb);
	remove_child_from_children((GPid) -2);
	if (retval && retval != CMD_NO_WAIT) {
		siril_log_error(_("Error in line %d ('%s'): %s.\n"), 1, linea, cmd_err_to_str(retval));
		memset(word, 0, sizeof word);
		return 1;
	}
	if (retval != CMD_NO_WAIT && waiting_for_thread())
		retval = 1;
	else retval = 0;
	memset(word, 0, sizeof word);
	return retval;
}

static gpointer hilo_motor(gpointer data) {
	arrancar_siril();
	for (;;) {
		orden *o = g_async_queue_pop(cola);
		gchar *copia = g_strdup(o->linea);  /* parse_line modifica el texto */
		gint64 t0 = g_get_monotonic_time();
		evento_comando(o->id, o->linea, "inicio", -1);
		com.stop_script = FALSE;
		int r = ejecutar_linea(copia);
		evento_comando(o->id, o->linea, r ? "error" : "ok", g_get_monotonic_time() - t0);
		g_free(copia);
		g_free(o->linea);
		g_free(o);
		g_atomic_int_dec_and_test(&pendientes);
	}
	return NULL;
}

/* ── API ─────────────────────────────────────────────────────────────────── */

int siril_puente_iniciar(const char *carpeta) {
	if (cola) return -1;
	gui_iface.log_message = puente_log;
	gui_iface.set_progress = puente_progreso;
	carpeta_inicial = carpeta && carpeta[0] ? g_strdup(carpeta) : NULL;
	cola = g_async_queue_new();
	g_thread_unref(g_thread_new("siril-puente", hilo_motor, NULL));
	return 0;
}

int siril_puente_montar_opfs(const char *ruta) {
#ifdef PUENTE_OPFS
	backend_t opfs = wasmfs_create_opfs_backend();
	return opfs && wasmfs_create_directory(ruta, 0777, opfs) == 0 ? 0 : -1;
#else
	(void) ruta;
	return -1;
#endif
}

int siril_puente_enviar(const char *linea) {
	if (!cola || !linea) return -1;
	orden *o = g_new(orden, 1);
	int id = g_atomic_int_add(&siguiente_id, 1) + 1;
	o->id = id;
	o->linea = g_strdup(linea);
	g_atomic_int_inc(&pendientes);
	/* tras el push la orden es del hilo del motor, que puede ejecutarla y liberarla antes de
	 * volver de aquí: no se toca más (leer o->id después devolvía basura a veces, W11) */
	g_async_queue_push(cola, o);
	return id;
}

char *siril_puente_eventos(void) {
	char *r = NULL;
	g_mutex_lock(&ev_mutex);
	if (eventos && eventos->len) {
		r = g_string_free(eventos, FALSE);
		eventos = NULL;
	}
	g_mutex_unlock(&ev_mutex);
	return r;
}

void siril_puente_liberar(char *texto) {
	g_free(texto);
}

char *siril_puente_memoria(void) {
	GString *e = g_string_new("{");
#ifdef __EMSCRIPTEN__
	/* la memoria de wasm solo crece: su tamaño es el máximo que se ha necesitado */
	struct mallinfo mi = mallinfo();
	g_string_append_printf(e, "\"reservada\":%zu,\"en_uso\":%zu,\"maxima\":%zu,\"limite\":%" G_GUINT64_FORMAT,
			emscripten_get_heap_size(), (size_t) mi.uordblks, emscripten_get_heap_max(),
			(guint64) g_atomic_int_get(&siril_web_limite_mb) * BYTES_IN_A_MB);
	g_string_append_c(e, ',');
#endif
	/* lo que Siril cree que puede usar (decide cuántas imágenes procesa a la vez) */
	g_string_append_printf(e, "\"disponible\":%" G_GUINT64_FORMAT ",\"hilos\":%d}",
			(guint64) get_available_memory(), com.max_thread);
	return g_string_free(e, FALSE);
}

int siril_puente_limitar_memoria(int mb) {
#ifdef __EMSCRIPTEN__
	if (mb < 0) mb = 0;
	gint antes = g_atomic_int_get(&siril_web_limite_mb);
	g_atomic_int_set(&siril_web_limite_mb, mb);   /* parche 0013 (OS_utils.c) */
	if (mb != antes) {
		if (mb) siril_log_message(_("Memory limit of the web engine: %d MB\n"), mb);
		else siril_log_message(_("Memory limit of the web engine: none (WebAssembly maximum)\n"));
	}
	return 0;
#else
	(void) mb;
	return -1;
#endif
}

int siril_puente_espacio_libre(int mb) {
#ifdef __EMSCRIPTEN__
	g_atomic_int_set(&siril_web_disco_libre_mb, mb < 0 ? -1 : mb);   /* parche 0013 (OS_utils.c) */
	return 0;
#else
	(void) mb;
	return -1;
#endif
}

int siril_puente_ocupado(void) {
	return g_atomic_int_get(&pendientes) > 0;
}

void siril_puente_cancelar(void) {
	orden *o;
	if (!cola) return;
	while ((o = g_async_queue_try_pop(cola))) {
		evento_comando(o->id, o->linea, "cancelado", -1);
		g_free(o->linea);
		g_free(o);
		g_atomic_int_dec_and_test(&pendientes);
	}
	com.stop_script = TRUE;
	processing_request_cancel();
}
