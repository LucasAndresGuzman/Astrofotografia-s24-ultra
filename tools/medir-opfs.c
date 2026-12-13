// medir-opfs.c — microprueba de E/S de WasmFS en memoria y en OPFS (bloque W11b).
// SPDX-License-Identifier: GPL-3.0-or-later
// Escribe y lee 16 MB con distintos tamaños de bloque, con read/write y con stdio (búfer por
// defecto de musl, 1 KB, y búferes propios de 64 KB a 4 MB), y mide abrir, cerrar y stat.
// Lo compila y lo abre en Chromium tools/medir-opfs.sh.
#include <emscripten/wasmfs.h>
#include <emscripten/emscripten.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/stat.h>
#define TAM (16u << 20)
static double ahora(void) { return emscripten_get_now(); }
static char *buf;
static void prueba_fd(const char *dir, size_t bloque) {
  char ruta[256]; snprintf(ruta, sizeof ruta, "%s/f-%zu", dir, bloque);
  double t0 = ahora();
  int fd = open(ruta, O_CREAT | O_TRUNC | O_WRONLY, 0644);
  for (size_t p = 0; p < TAM; p += bloque) write(fd, buf + p, bloque);
  close(fd);
  double t1 = ahora();
  fd = open(ruta, O_RDONLY);
  for (size_t p = 0; p < TAM; p += bloque) read(fd, buf + p, bloque);
  close(fd);
  double t2 = ahora();
  size_t n = TAM / bloque;
  printf("%-6s fd    bloque %8zu: escribir %7.0f ms (%6.1f us/op, %6.1f MB/s)  leer %7.0f ms (%6.1f us/op, %6.1f MB/s)\n",
    dir, bloque, t1 - t0, (t1 - t0) * 1000 / n, 16 / ((t1 - t0) / 1000), t2 - t1, (t2 - t1) * 1000 / n, 16 / ((t2 - t1) / 1000));
}
static void prueba_stdio(const char *dir, size_t bloque, size_t vbuf) {
  char ruta[256]; snprintf(ruta, sizeof ruta, "%s/s-%zu", dir, bloque);
  double t0 = ahora();
  char *vb = vbuf ? malloc(vbuf) : NULL; FILE *f = fopen(ruta, "wb"); if (vbuf) setvbuf(f, vb, _IOFBF, vbuf);
  for (size_t p = 0; p < TAM; p += bloque) fwrite(buf + p, 1, bloque, f);
  fclose(f);
  double t1 = ahora();
  f = fopen(ruta, "rb"); if (vbuf) setvbuf(f, vb, _IOFBF, vbuf);
  for (size_t p = 0; p < TAM; p += bloque) fread(buf + p, 1, bloque, f);
  fclose(f);
  double t2 = ahora(); free(vb);
  printf("%-6s stdio bloque %8zu búfer %7zu: escribir %7.0f ms  leer %7.0f ms\n", dir, bloque, vbuf, t1 - t0, t2 - t1);
}
int main(void) {
  buf = malloc(TAM); for (size_t i = 0; i < TAM; i++) buf[i] = i * 7;
  wasmfs_create_directory("/opfs", 0777, wasmfs_create_opfs_backend());
  mkdir("/mem", 0777);
  const char *dirs[] = { "/mem", "/opfs" };
  for (int d = 0; d < 2; d++) {
    size_t bloques[] = { 2880, 28800, 262144, 1 << 20 };
    for (int i = 0; i < 4; i++) prueba_fd(dirs[d], bloques[i]);
    prueba_stdio(dirs[d], 2880, 0);
    size_t vb[] = { 65536, 262144, 1 << 20, 4 << 20 };
    for (int i = 0; i < 4; i++) { prueba_stdio(dirs[d], 2880, vb[i]); prueba_stdio(dirs[d], 28800, vb[i]); }
  }
  // tiempo de abrir/cerrar
  double t0 = ahora();
  for (int i = 0; i < 200; i++) { int fd = open("/opfs/f-2880", O_RDONLY); close(fd); }
  printf("abrir+cerrar OPFS (lectura): %.0f us\n", (ahora() - t0) * 1000 / 200);
  t0 = ahora();
  for (int i = 0; i < 200; i++) { int fd = open("/opfs/f-2880", O_RDWR); close(fd); }
  printf("abrir+cerrar OPFS (escritura): %.0f us\n", (ahora() - t0) * 1000 / 200);
  t0 = ahora();
  struct stat st; for (int i = 0; i < 200; i++) stat("/opfs/f-2880", &st);
  printf("stat OPFS: %.0f us\n", (ahora() - t0) * 1000 / 200);
  printf("FIN OK\n");
  return 0;
}
