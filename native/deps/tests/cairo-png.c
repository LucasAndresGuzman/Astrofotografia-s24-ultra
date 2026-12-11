/* Prueba de cairo: dibuja un gráfico sencillo (fondo, una "estrella" y una curva) y lo guarda
 * como PNG y como SVG, los dos formatos con los que Siril guarda sus gráficos (siril_plot.c).
 * Uso: cairo-png salida.png salida.svg */
#include <cairo.h>
#include <cairo-svg.h>
#include <math.h>
#include <stdio.h>

static void dibuja(cairo_t *cr) {
    cairo_set_source_rgb(cr, 0.05, 0.05, 0.1);              /* cielo */
    cairo_paint(cr);
    cairo_set_source_rgb(cr, 1, 1, 1);                       /* estrella en (50,50) */
    cairo_arc(cr, 50, 50, 8, 0, 2 * M_PI);
    cairo_fill(cr);
    cairo_set_source_rgb(cr, 0.2, 0.8, 0.2);                 /* curva de luz */
    cairo_set_line_width(cr, 2);
    for (int x = 100; x < 300; x += 5)
        cairo_line_to(cr, x, 100 + 40 * sin(x / 20.0));
    cairo_stroke(cr);
}

int main(int argc, char **argv) {
    if (argc < 3) { fprintf(stderr, "uso: %s salida.png salida.svg\n", argv[0]); return 2; }
    cairo_surface_t *s = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, 320, 200);
    cairo_t *cr = cairo_create(s);
    dibuja(cr);
    cairo_status_t st = cairo_surface_write_to_png(s, argv[1]);
    cairo_destroy(cr); cairo_surface_destroy(s);
    if (st != CAIRO_STATUS_SUCCESS) { fprintf(stderr, "png: %s\n", cairo_status_to_string(st)); return 1; }
    s = cairo_svg_surface_create(argv[2], 320, 200);
    cr = cairo_create(s);
    dibuja(cr);
    cairo_destroy(cr); cairo_surface_finish(s);
    st = cairo_surface_status(s); cairo_surface_destroy(s);
    if (st != CAIRO_STATUS_SUCCESS) { fprintf(stderr, "svg: %s\n", cairo_status_to_string(st)); return 1; }
    printf("cairo %s: PNG y SVG escritos\n", cairo_version_string());
    return 0;
}
