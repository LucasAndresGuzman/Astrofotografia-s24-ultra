/* Prueba mínima del cross-file wasm32 (W1): C, matemáticas, archivos y C++ enlazado. */
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <stdint.h>

int suma_ordenada(int *v, int n); /* hola.cpp (std::sort) */

int main(void) {
	printf("hola desde wasm32: sizeof(void*)=%zu, sizeof(long)=%zu\n", sizeof(void *), sizeof(long));
	double x = 0;
	for (int i = 1; i <= 1000; i++) x += sin(i) * exp(-i / 500.0);
	printf("matemáticas: %.10f\n", x);
	/* sistema de archivos en memoria de Emscripten (MEMFS), como usará Siril */
	FILE *f = fopen("/tmp/prueba.bin", "wb");
	if (!f) { printf("FALLO fopen escritura\n"); return 1; }
	for (uint32_t i = 0; i < 100000; i++) fwrite(&i, 4, 1, f);
	fclose(f);
	f = fopen("/tmp/prueba.bin", "rb");
	uint32_t v, ok = 1;
	for (uint32_t i = 0; i < 100000; i++) { if (fread(&v, 4, 1, f) != 1 || v != i) ok = 0; }
	fclose(f);
	printf("archivos: %s\n", ok ? "OK" : "FALLO");
	int datos[] = { 5, 3, 9, 1, 7 };
	printf("C++: %d\n", suma_ordenada(datos, 5));
	printf("FIN %s\n", ok ? "OK" : "FALLO");
	return ok ? 0 : 1;
}
