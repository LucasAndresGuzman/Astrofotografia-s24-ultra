/*
 * siril_puente.h — API mínima para controlar el motor de Siril desde otra capa
 * (JavaScript en la versión web, W9; JNI/Kotlin en la app, etapa D).
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * El motor corre en un hilo propio: ninguna función de esta API bloquea a quien la llama.
 * Los comandos son los del lenguaje de scripts de Siril (una línea cada uno) y se ejecutan
 * en orden. Lo que pasa dentro (registro, progreso, inicio y fin de cada comando) se recoge
 * como eventos JSON que la otra capa lee cuando quiere (p. ej. cada 100 ms).
 *
 * Eventos (un objeto JSON por línea):
 *   {"tipo":"listo","version":"siril 1.5.0-..."}             el motor ya acepta comandos
 *   {"tipo":"registro","texto":"...","color":"red"}           una línea del registro de Siril
 *   {"tipo":"progreso","fraccion":0.42,"texto":"..."}         fracción 0..1 o -1 si no se sabe
 *   {"tipo":"comando","id":3,"linea":"stack ...","estado":"inicio"}
 *   {"tipo":"comando","id":3,"linea":"stack ...","estado":"ok","ms":1234}   (o "error"/"cancelado")
 */
#ifndef SIRIL_PUENTE_H
#define SIRIL_PUENTE_H

#ifdef __cplusplus
extern "C" {
#endif

/* Arranca el motor en su hilo. carpeta: directorio de trabajo inicial (o NULL).
 * Devuelve 0, o -1 si ya estaba arrancado. El evento "listo" indica que terminó. */
int siril_puente_iniciar(const char *carpeta);

/* Solo en el motor web compilado con WasmFS (-DPUENTE_OPFS): monta el sistema de archivos
 * privado del origen (OPFS) en ruta. Llamar antes de siril_puente_iniciar, desde un Worker.
 * Devuelve 0, o -1 si no se pudo o el motor no tiene OPFS. */
int siril_puente_montar_opfs(const char *ruta);

/* Encola una línea de comando. Devuelve su número (1, 2, ...) para seguirla en los eventos. */
int siril_puente_enviar(const char *linea);

/* Eventos pendientes, una línea JSON por evento, o NULL si no hay ninguno.
 * Quien llama libera el texto con siril_puente_liberar(). */
char *siril_puente_eventos(void);
void siril_puente_liberar(char *texto);

/* Memoria en JSON (liberar con siril_puente_liberar), en bytes: {"reservada": memoria wasm
 * reservada (solo crece: es el máximo usado), "en_uso": la ocupada por malloc ahora,
 * "maxima": límite de la memoria wasm, "disponible": la que Siril cree que puede usar,
 * "hilos": hilos de OpenMP de Siril, "limite": el de siril_puente_limitar_memoria en bytes,
 * 0 sin límite}. Fuera de wasm solo "disponible" e "hilos". */
char *siril_puente_memoria(void);

/* Límite de memoria del motor en MB (E14): Siril no cree tener más que esto, menos lo que ya
 * ocupa, y reparte su trabajo (bloques del apilado, hilos…) para no pasar de ahí. 0: sin
 * límite (el máximo de wasm). Se puede cambiar en cualquier momento; vale desde el siguiente
 * cálculo de memoria de Siril. Devuelve 0, o -1 fuera de wasm (en la app lo decidirá el
 * sistema). También sale en siril_puente_memoria() como "limite". */
int siril_puente_limitar_memoria(int mb);

/* Espacio libre en el disco donde Siril escribe, en MB (E14), para que compruebe si caben los
 * intermedios antes de convertir o alinear. -1: no se sabe (no frena nada). Solo hace falta en
 * wasm, donde el statvfs de Emscripten es inventado (~1,9 GiB siempre). Devuelve 0, o -1 fuera
 * de wasm (allí Siril lo mira en el sistema). */
int siril_puente_espacio_libre(int mb);

/* 1 si hay un comando en marcha o en cola, 0 si no. */
int siril_puente_ocupado(void);

/* Vacía la cola y pide a Siril que cancele el comando en marcha. */
void siril_puente_cancelar(void);

#ifdef __cplusplus
}
#endif
#endif
