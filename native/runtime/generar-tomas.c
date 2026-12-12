/*
 * generar-tomas.c — genera en el propio teléfono las tomas sintéticas de la prueba (C4).
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Es la parte "render + ruido" de tools/testdata.py escrita en C: la escena (estrellas,
 * píxeles calientes y desplazamiento/giro de cada toma) viene de un archivo de texto que
 * crea `tools/testdata.py escena`, y así el paquete no tiene que llevar ~200 MB de FITS.
 * El ruido sale de un generador entero (splitmix64 + Box-Muller), igual en x86_64 y ARM64,
 * de modo que el build de Linux produce las mismas tomas que el teléfono.
 *
 * Uso: generar-tomas ESCENA.txt CARPETA [--verdad VERDAD.fits]
 *   escribe CARPETA/light_001.fits ... (float32, valores 0..1, mismo formato que testdata.py)
 *   y con --verdad también la toma 1 sin ruido, para las métricas (fuera de CARPETA, para que
 *   Siril no la tome por una toma más).
 *
 * Formato de ESCENA.txt (números separados por espacios o saltos de línea):
 *   W H SIGMA SEMILLA
 *   NESTRELLAS   y NESTRELLAS líneas "x y flujo sigma tono"
 *   NCALIENTES   y NCALIENTES líneas "x y"
 *   NTOMAS       y NTOMAS líneas "dx dy giro_rad"
 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { double x, y, f, s, t; } estrella;

static uint64_t estado;
static uint64_t splitmix64(void) {
	uint64_t z = (estado += 0x9E3779B97F4A7C15ULL);
	z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
	z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
	return z ^ (z >> 31);
}
static double uniforme(void) { /* (0, 1] */
	return ((splitmix64() >> 11) + 1) * (1.0 / 9007199254740992.0);
}
static double normal(void) { /* Box-Muller, una muestra por llamada (simple y determinista) */
	double u1 = uniforme(), u2 = uniforme();
	return sqrt(-2.0 * log(u1)) * cos(2.0 * M_PI * u2);
}

static void fallo(const char *msg) { fprintf(stderr, "generar-tomas: %s\n", msg); exit(1); }

static void leer(FILE *f, const char *fmt, void *p) {
	if (fscanf(f, fmt, p) != 1) fallo("ESCENA.txt incompleto o mal formado");
}

/* FITS float32 big-endian, 3 planos, mismo encabezado que write_fits() de testdata.py */
static void escribir_fits(const char *ruta, const float *img, int w, int h) {
	FILE *f = fopen(ruta, "wb");
	if (!f) { perror(ruta); exit(1); }
	char hdr[2880], card[81];
	memset(hdr, ' ', sizeof hdr);
	const char *fmt[] = { "SIMPLE  = %20s", "BITPIX  = %20d", "NAXIS   = %20d", "NAXIS1  = %20d",
		"NAXIS2  = %20d", "NAXIS3  = %20d", "BZERO   = %20s", "BSCALE  = %20s", "END" };
	for (int i = 0; i < 9; i++) {
		switch (i) {
		case 0: snprintf(card, sizeof card, fmt[i], "T"); break;
		case 1: snprintf(card, sizeof card, fmt[i], -32); break;
		case 2: snprintf(card, sizeof card, fmt[i], 3); break;
		case 3: snprintf(card, sizeof card, fmt[i], w); break;
		case 4: snprintf(card, sizeof card, fmt[i], h); break;
		case 5: snprintf(card, sizeof card, fmt[i], 3); break;
		case 6: snprintf(card, sizeof card, fmt[i], "0.0"); break;
		case 7: snprintf(card, sizeof card, fmt[i], "1.0"); break;
		default: snprintf(card, sizeof card, "%s", fmt[i]);
		}
		memcpy(hdr + 80 * i, card, strlen(card));
	}
	fwrite(hdr, 1, sizeof hdr, f);
	size_t n = (size_t)3 * w * h;
	unsigned char *be = malloc(n * 4);
	if (!be) fallo("sin memoria");
	for (size_t i = 0; i < n; i++) {
		uint32_t u;
		memcpy(&u, &img[i], 4);
		be[4 * i] = u >> 24; be[4 * i + 1] = u >> 16; be[4 * i + 2] = u >> 8; be[4 * i + 3] = u;
	}
	fwrite(be, 1, n * 4, f);
	free(be);
	static const char ceros[2880];
	size_t resto = (n * 4) % 2880;
	if (resto) fwrite(ceros, 1, 2880 - resto, f);
	if (fclose(f)) { perror(ruta); exit(1); }
}

/* Escena sin ruido vista desde una toma desplazada (dx,dy) y girada th radianes */
static void render(double *img, int W, int H, const estrella *st, int ns,
		double dx, double dy, double th) {
	double cx = W / 2.0, cy = H / 2.0, co = cos(th), si = sin(th);
	size_t plano = (size_t)W * H;
	for (int y = 0; y < H; y++)
		for (int x = 0; x < W; x++) {
			double u = co * (x - cx) - si * (y - cy) + cx + dx;
			double v = si * (x - cx) + co * (y - cy) + cy + dy;
			double a = (u - 560) / 170, b = (v - 380) / 110;
			double n1 = exp(-(a * a + b * b));
			a = (u - 690) / 90; b = (v - 430) / 140;
			double n2 = exp(-(a * a + b * b));
			double bg = 0.07 + 0.03 * y / H;
			size_t i = (size_t)y * W + x;
			img[i] = bg + .07 * n1 + .02 * n2;
			img[plano + i] = bg + .02 * n1 + .03 * n2;
			img[2 * plano + i] = bg + .03 * n1 + .07 * n2;
		}
	for (int k = 0; k < ns; k++) {
		const estrella *s = &st[k];
		double a = s->x - cx - dx, b = s->y - cy - dy;
		double px = co * a + si * b + cx, py = -si * a + co * b + cy;
		int x0 = (int)px - 7, x1 = (int)px + 8, y0 = (int)py - 7, y1 = (int)py + 8;
		if (x1 < 0 || y1 < 0 || x0 >= W || y0 >= H) continue;
		if (x0 < 0) x0 = 0;
		if (y0 < 0) y0 = 0;
		if (x1 > W) x1 = W;
		if (y1 > H) y1 = H;
		double col[3] = { 1.0, 0.9 + 0.1 * s->t, 0.8 + 0.3 * s->t };
		for (int y = y0; y < y1; y++)
			for (int x = x0; x < x1; x++) {
				double g = s->f * exp(-((x - px) * (x - px) + (y - py) * (y - py)) / (2 * s->s * s->s));
				for (int c = 0; c < 3; c++) img[c * plano + (size_t)y * W + x] += g * col[c];
			}
	}
}

int main(int argc, char **argv) {
	if (argc < 3) {
		fprintf(stderr, "uso: %s ESCENA.txt CARPETA [--verdad VERDAD.fits]\n", argv[0]);
		return 2;
	}
	const char *verdad = argc > 4 && !strcmp(argv[3], "--verdad") ? argv[4] : NULL;
	FILE *f = fopen(argv[1], "r");
	if (!f) { perror(argv[1]); return 1; }
	int W, H, ns, nh, nt;
	double sigma;
	unsigned long long semilla;
	leer(f, "%d", &W); leer(f, "%d", &H); leer(f, "%lf", &sigma); leer(f, "%llu", &semilla);
	if (W <= 0 || H <= 0 || W > 20000 || H > 20000) fallo("tamaño no válido");
	leer(f, "%d", &ns);
	if (ns < 0 || ns > 100000) fallo("número de estrellas no válido");
	estrella *st = calloc(ns ? ns : 1, sizeof *st);
	for (int k = 0; k < ns; k++) {
		leer(f, "%lf", &st[k].x); leer(f, "%lf", &st[k].y); leer(f, "%lf", &st[k].f);
		leer(f, "%lf", &st[k].s); leer(f, "%lf", &st[k].t);
	}
	leer(f, "%d", &nh);
	if (nh < 0 || nh > 100000) fallo("número de píxeles calientes no válido");
	int *hot = calloc(2 * (nh ? nh : 1), sizeof *hot);
	for (int k = 0; k < nh; k++) {
		leer(f, "%d", &hot[2 * k]); leer(f, "%d", &hot[2 * k + 1]);
		if (hot[2 * k] < 0 || hot[2 * k] >= W || hot[2 * k + 1] < 0 || hot[2 * k + 1] >= H)
			fallo("píxel caliente fuera de la imagen");
	}
	leer(f, "%d", &nt);
	if (nt <= 0 || nt > 1000) fallo("número de tomas no válido");

	estado = semilla;
	size_t plano = (size_t)W * H;
	double *img = malloc(3 * plano * sizeof *img);
	float *out = malloc(3 * plano * sizeof *out);
	if (!st || !hot || !img || !out) fallo("sin memoria");
	char ruta[4096];
	for (int k = 0; k < nt; k++) {
		double dx, dy, th;
		leer(f, "%lf", &dx); leer(f, "%lf", &dy); leer(f, "%lf", &th);
		render(img, W, H, st, ns, dx, dy, th);
		if (k == 0 && verdad) {
			for (size_t i = 0; i < 3 * plano; i++) out[i] = (float)img[i];
			escribir_fits(verdad, out, W, H);
		}
		for (size_t i = 0; i < 3 * plano; i++) img[i] += sigma * normal();
		for (int j = 0; j < nh; j++)
			for (int c = 0; c < 3; c++) img[c * plano + (size_t)hot[2 * j + 1] * W + hot[2 * j]] = 1.0;
		for (size_t i = 0; i < 3 * plano; i++)
			out[i] = (float)(img[i] < 0 ? 0 : img[i] > 1 ? 1 : img[i]);
		snprintf(ruta, sizeof ruta, "%s/light_%03d.fits", argv[2], k + 1);
		escribir_fits(ruta, out, W, H);
		printf("%s\n", ruta);
		fflush(stdout);
	}
	fclose(f);
	free(st); free(hot); free(img); free(out);
	return 0;
}
