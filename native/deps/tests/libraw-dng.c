/* Prueba de LibRaw: abre un DNG, desempaqueta el RAW y vuelca lo leído en JSON.
 * Usa la API C de LibRaw, la misma que Siril (src/io/image_formats_libraries.c).
 * Uso: libraw-dng archivo.dng */
#include <stdio.h>
#include <libraw/libraw.h>

int main(int argc, char **argv) {
    if (argc < 2) { fprintf(stderr, "uso: %s archivo.dng\n", argv[0]); return 2; }
    libraw_data_t *raw = libraw_init(0);
    int r = libraw_open_file(raw, argv[1]);
    if (r != LIBRAW_SUCCESS) { fprintf(stderr, "open: %s\n", libraw_strerror(r)); return 1; }
    r = libraw_unpack(raw);
    if (r != LIBRAW_SUCCESS) { fprintf(stderr, "unpack: %s\n", libraw_strerror(r)); return 1; }
    const unsigned short *px = raw->rawdata.raw_image;
    unsigned w = raw->sizes.raw_width, h = raw->sizes.raw_height;
    if (!px) { fprintf(stderr, "sin raw_image (¿no es Bayer?)\n"); return 1; }
    long long sum = 0;
    for (unsigned i = 0; i < w * h; i++) sum += px[i];
    char pat[5];
    for (int i = 0; i < 4; i++) pat[i] = raw->idata.cdesc[libraw_COLOR(raw, i / 2, i % 2)];
    pat[4] = 0;
    printf("{\"version\": \"%s\", \"dng\": %d, \"width\": %u, \"height\": %u,"
           " \"black\": %u, \"maximum\": %u, \"cdesc\": \"%s\", \"pattern\": \"%s\","
           " \"sum\": %lld, \"pixels\": {\"0,0\": %u, \"0,1\": %u, \"1,0\": %u, \"1,1\": %u,"
           " \"100,200\": %u, \"%u,%u\": %u}}\n",
           libraw_version(), raw->idata.dng_version != 0, w, h,
           raw->color.black, raw->color.maximum, raw->idata.cdesc, pat, sum,
           px[0], px[1], px[w], px[w + 1], px[100 * w + 200], h - 1, w - 1, px[w * h - 1]);
    libraw_close(raw);
    return 0;
}
