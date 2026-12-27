# I3 · Ficha de tienda

Hecho: textos, capturas automáticas, icono, imagen de cabecera y política de privacidad, en español e
inglés. Qué es cada cosa y qué falta para publicar: [docs/tienda.md](../tienda.md).

## Piezas

- `tools/tomas-tienda.py`: 12 fotos simuladas de Orión con las estrellas de Tycho-2, gradiente de ciudad,
  ruido, deriva y el EXIF del tele de 3×.
- `tools/capturas-tienda.sh` + `.mjs`: el recorrido con el motor real en el sitio publicable. Mide 405×720
  a escala 8/3 = 1080×1920. Falla si algún paso da error. No corre en la integración continua.
- `tools/comprobar-tienda.py`: en `tools/test-proyectos.sh`. Límites y medidas; la política con los mismos
  apartados, enlaces y fecha en los dos idiomas; y que el código no use permisos (ubicación, cámara…) ni se
  conecte a otros sitios. Es una búsqueda de texto: avisa de lo evidente, no demuestra que no pase nada más.

## Fallos de la app que salieron al hacerlo

**El fondo automático engañaba en la vista previa.** Con un gradiente fuerte (cielo de ciudad), la vista
previa enseñaba una franja de color que el resultado no tenía, o el resplandor se quedaba. El modelo
automático de Siril separa «estructura» de «fondo» según el ruido, y la copia reducida tiene menos ruido:
tomaba el borde brillante por una nebulosa. Siril ya trae la solución, `-simplified`: quita antes un
polinomio rígido. Ahora Editar usa siempre `subsky -auto -scale=E -simplified -degree=2`.

Medido con las 12 fotos simuladas apiladas (resto del gradiente, ×1000, canal verde; sin corregir, 55):

| | foto entera | copia de 1024 px | copia sin ruido |
|---|---|---|---|
| antes, suavidad 5 | 28,0 | 51,1 | 54,8 |
| antes, suavidad 2 | 0,2 | 0,4 | 46,0 |
| **ahora, suavidad 5** | **0,1** | **0,3** | **0,2** |

Y con una nebulosa grande añadida (altura 30): antes quedaba en 15,2 y ahora en 26,8. Con suavidad 2 baja a
2,6 en la foto entera, antes y ahora: bajar la suavidad se come las nebulosas. Los proyectos editados antes
no cambian hasta que se vuelva a aplicar.

**El informe de fallos llevaba nombres de fotos.** La app dice que no, pero Siril los escribe en su registro
(«Reading JPG: file Casa de Ana 2.jpg»). `sinNombres()` los quita. Lo escrito a mano en la consola puede
seguir saliendo, y la política lo dice.

**La guía decía que las fotos de ejemplo se descargan**: se fabrican en el dispositivo.

## Qué lleva una foto exportada

Probado con siril-cli y JPEG con ubicación en el EXIF: los JPG, PNG, TIFF y FITS exportados no llevan
ubicación ni cámara. El TIFF conserva la fecha; el FITS, la fecha y el nombre de la primera foto. Si se
importan FITS que ya traen coordenadas u observador, el FITS exportado los conserva; los demás, no.
