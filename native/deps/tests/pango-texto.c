/* Prueba de pango + cairo: escribe un título como los de los gráficos de Siril
 * (siril_plot.c usa pango_cairo_create_layout + markup) y lo guarda en PNG.
 * Uso: pango-texto salida.png */
#include <pango/pangocairo.h>
#include <stdio.h>

int main(int argc, char **argv) {
    if (argc < 2) { fprintf(stderr, "uso: %s salida.png\n", argv[0]); return 2; }
    cairo_surface_t *s = cairo_image_surface_create(CAIRO_FORMAT_RGB24, 400, 80);
    cairo_t *cr = cairo_create(s);
    cairo_set_source_rgb(cr, 1, 1, 1);
    cairo_paint(cr);
    cairo_set_source_rgb(cr, 0, 0, 0);
    PangoLayout *layout = pango_cairo_create_layout(cr);
    pango_layout_set_markup(layout, "<b>Curva de luz</b> · M42", -1);
    PangoFontDescription *desc = pango_font_description_from_string("Sans 24");
    pango_layout_set_font_description(layout, desc);
    cairo_move_to(cr, 10, 20);
    pango_cairo_show_layout(cr, layout);
    int w, h;
    pango_layout_get_pixel_size(layout, &w, &h);
    pango_font_description_free(desc);
    g_object_unref(layout);
    cairo_destroy(cr);
    cairo_status_t st = cairo_surface_write_to_png(s, argv[1]);
    cairo_surface_destroy(s);
    printf("pango %s: texto de %dx%d px\n", pango_version_string(), w, h);
    return (st == CAIRO_STATUS_SUCCESS && w > 50) ? 0 : 1;
}
