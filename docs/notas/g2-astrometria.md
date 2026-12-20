# G2 · Astrometría

Plan: «Resolver la placa y anotar objetos sobre la imagen».
Hecho cuando: «Resuelve el conjunto de referencia».

- G2a: que Siril resuelva fotos de móvil en el navegador, con los catálogos de G1 y sin
  conexión, y el módulo que arma los pasos y lee la solución.
- G2b: la pantalla **Astrometría** (abajo).
- Queda G2c: anotar objetos sobre la imagen con el WCS.

## Sin astrometry.net: hace falta un centro aproximado

`platesolve` de Siril tiene dos solucionadores: astrometry.net (a ciegas, un programa aparte
con índices de varios GB: no hay en wasm) y el propio, que necesita el centro aproximado, la
focal y el tamaño de píxel. Para el centro, la persona elegirá un objeto conocido que caiga
cerca del centro de la foto (M42, las Pléyades, Betelgeuse…). Para la escala, la focal
equivalente en 35 mm del EXIF (`FocalLengthIn35mmFilm`) o la cámara elegida:

- píxel equivalente (µm) = 43,27 mm (diagonal del formato de 35 mm) / diagonal de la imagen
  en píxeles. Con la focal equivalente da la escala correcta (`escalaCamara`).
- S24 Ultra (`CAMARAS`): gran angular 13 mm, principal 23 mm, tele 3× 67 mm, tele 5× 111 mm.
  A 2000 × 1500 la principal da 155″/px y 86° × 65°; el tele 5×, 32″/px y 17° × 13°.

La focal de fábrica no es exacta (la de verdad cambia un 3–4 %), pero Siril ajusta la escala.

## Las fotos de referencia: `tools/cielo-real.py`

No hay fotos de móvil con astrometría conocida en el repositorio, así que se fabrican con el
cielo de verdad: Siril (wasm, con los catálogos de G1) da las estrellas de cada campo con
`conesearch`, y `cielo-real.py` las pinta como un móvil: proyección gnómica con el centro,
la escala y el giro pedidos, distorsión radial de barril (`--k1`), fondo con gradiente, ruido
y las brillantes saturadas. La verdad queda en un JSON.

## Lo que fallaba: parche 0015

El solucionador de Siril está pensado para telescopios (0,5–5″/px y menos de 5° de campo).
Con fotos de móvil (30–160″/px, hasta 90°) fallaba por cuatro motivos, medidos con siril-cli
y estas fotos:

1. **La tolerancia del centro es de unos 0,6°**, sea cual sea el campo (medido con recortes
   de 13°, 27° y 56°): con el centro a 1° de la verdad, la primera resolución ya falla.
   La búsqueda cercana (`siril_near_platesolve`) prueba otros centros, pero los separaba medio
   campo (9° con el tele 5×). Ahora, como mucho 0,6° (unos 900 centros con radio 10°: de 1 a
   6 s).
2. **El cono de la búsqueda cercana** traía las estrellas a menos del radio de búsqueda del
   centro aproximado, no ese radio más medio campo: a los centros del borde les faltaban
   casi todas.
3. **La comprobación de la primera transformación** pedía simetría con 0,1″/px de margen
   absoluto: un 10 % a 1″/px, un 0,06 % a 161″/px. La distorsión de la lente lo rompe y la
   foto entera fallaba o no según qué estrellas se emparejaran («Transformation matrix is
   invalid»). Ahora, el mayor de 0,1 y el 5 % de la escala.
4. **El emparejado fino** (`new_star_match` y `re_star_match`, tras el de triángulos) usaba
   un radio de 5 unidades del catálogo, que en astrometría son segundos de arco: 5 px en un
   telescopio, 0,03 px a 161″/px. No entraba casi ninguna estrella y los polinomios de
   distorsión (SIP) no salían nunca: solución lineal, con 30″ de error en el centro y 0,2° en
   el giro. Ahora, al menos 5 px de la imagen. En el registro de imágenes, todo igual (la
   prueba de referencia de Linux da lo mismo).

Con el parche, la foto entera se resuelve con distorsión de hasta un 1 % en las esquinas
(principal) o un 2 % (tele 3×); antes fallaba con un 0,3 %. Fallos también en escritorio:
candidato a upstream.

## El plan de resolución: `web/app/astrometria.js`

- Campo de hasta 25°: un paso, `platesolve RA,DEC -focal= -pixelsize= -nocrop -radius=10` y
  `save`. `-nocrop` porque, por encima de 5°, Siril solo busca estrellas en el centro.
- Más de 25° (principal, tele 3× a 30° × 23°): la foto entera con un centro equivocado no se
  resuelve (la proyección se aleja demasiado). Primero un recorte central de 25° con la
  búsqueda cercana, y luego la foto entera con el centro hallado (radio 2°), que es la que se
  guarda. Los recortes alrededor de otro punto no sirven: su proyección no es tangente ahí.
- `leerSolucion` lee «Image center», «Resolution» y «Up is … wrt. N» del registro. Siril a
  veces avisa «could not find a final solution at the updated center» con una solución buena
  (la tenía a la primera): cuenta como resuelta, con `aviso`.
- `leerWcs` lee la cabecera que guarda Siril: `CDELT` + `PC` (o `CD`), `CRPIX`, `CRVAL` y SIP
  de orden 3 (`A_`, `B_`, `AP_`, `BP_`). `pixelACielo` y `cieloAPixel` (píxeles FITS, desde 1
  y con la y hacia arriba) serán los de las anotaciones de G2c.

## La prueba: `tools/test-astrometria-web.sh` (también en CI)

En Chromium con el motor wasm real y los catálogos en OPFS:

| Caso | Campo | Pista | Desvío | Pasos | Tiempo |
|---|---|---|---|---|---|
| Tele 5×, Orión | 18° × 13°, 32″/px, giro 12° | M42, focal 111 | 4,0° | 1 | 0,7 s |
| Tele 3×, Pléyades–Híades | 31° × 23°, 55″/px, giro 175° | M45, focal 67 | 5,1° | 2 | 2,0 s |
| Principal 1×, Orión–Tauro | 90° × 67°, 161″/px, giro −8° | Betelgeuse, focal 23 | 7,2° | 2 | 2,5 s |

En los tres: centro a 0,1″ o menos de la verdad, escala al 0,01 %, giro a 0,01° y las
estrellas de magnitud ≤ 6 (de 60 a 626) a menos de 0,03 px de donde las pone el WCS.

Sin el parche 0015, solo se resolvía el tele 5×.

## G2b: la pantalla Astrometría

`#/astrometria/<id>`, con un botón en el visor y en el proyecto (`vista-astrometria.js`):

- **¿Qué hay cerca del centro?** Se escribe y se elige de la lista (`objetos.js`). Los objetos
  salen de `objetos-cielo.js`, que genera `tools/objetos-cielo.py` a partir de los datos de
  anotación de Siril: los 110 Messier, 336 estrellas con nombre y las 88 constelaciones
  (a Siril le faltaba Libra). Añade los nombres en español (Nebulosa de Orión, Sirio, Cruz del
  Sur, Can Mayor…) y 18 objetos muy fotografiados fuera de Messier, sobre todo australes: las
  Nubes de Magallanes, Carina, Omega Centauri, 47 Tucanae, el Joyero, las Tres Marías, el
  centro de la Vía Láctea… La búsqueda no distingue acentos ni mayúsculas, entiende «m 42»,
  «ngc 224», «α Ori» y palabras sueltas, y en inglés da los nombres en inglés. La prueba de
  textos comprueba que el módulo generado está al día.
- **Cámara**: `exif.js` lee `FocalLengthIn35mmFilm` (y la marca y el modelo) del EXIF de la
  primera toma de luz, en JPEG y en TIFF/DNG. Si está, la cámara sale marcada. Si no, se
  elige 0,6×, 1×, 3× o 5× (como en la app de cámara) o se escribe la focal.
- **Resolver**: con los catálogos de G1 (si faltan, lo dice y lleva a Ajustes), los pasos de
  `planResolver` y el progreso («Paso 1 de 2…»). Si Siril no encuentra la solución, lo explica
  y dice qué revisar. La solución (centro, escala, campo, giro y a cuántos grados estaba el
  objeto elegido) y el WCS quedan en `astrometria.json` del proyecto. Siril guarda un FITS
  temporal del que se lee la cabecera. (Desde G3b, ese FITS resuelto reemplaza a
  `resultado.fit`: los mismos píxeles con el WCS, para el color fotométrico.) Si el resultado
  se vuelve a procesar, avisa de que la solución es vieja.

Pruebas:

- 5 pruebas unitarias × 2 de la búsqueda y del EXIF (JPEG y DNG fabricados en la prueba).
- Final de `tools/test-astrometria-web.sh`, con el motor real: un proyecto con la foto de la
  cámara principal como resultado y una luz con el EXIF de un S24 Ultra. La pantalla marca
  1× (23 mm), se busca «betel» y se resuelve en 3 s. Muestra el centro exacto y deja el WCS
  en `astrometria.json`. Al recargar, la solución sigue.
- Capturas en los cuatro modos: sin catálogos, buscar, fallo explicado y resuelta, y la
  resuelta en inglés.

## G2c: anotaciones en el visor

Con la astrometría resuelta, el visor dibuja encima de la foto las figuras y los nombres de las
constelaciones, los objetos Messier y los otros conocidos (con un círculo de su tamaño
aparente) y las estrellas con nombre. Debajo del zoom, **Anotar:** con tres botones
(Constelaciones, Objetos, Estrellas) que se encienden y apagan; se recuerda en el navegador.

### De dónde cae cada píxel

Antes de dibujar había que saber cómo se corresponde `vista.jpg` (la imagen del visor, con la
fila de arriba primero) con los píxeles del WCS (los de `resultado.fit`, desde 1 y con la y
hacia arriba). Medido con `siril-cli` sobre la foto sintética de la cámara principal,
buscando el centroide de las 14 estrellas más brillantes en el JPEG:

| Origen | `y` invertida | `y` tal cual |
|---|---|---|
| FITS resuelto → `savejpg` | 0,07 px | sin estrella |
| Lo mismo tras `resample -maxdim=1000` | 0,18 px | 51 px |
| JPEG de móvil → `load` → FITS (`ROWORDER = BOTTOM-UP`) → resuelto | 0,04 px | sin estrella |

O sea: `savejpg` escribe la fila de arriba de la foto primero y Siril guarda la de abajo primero,
también con las fotos JPEG del móvil. `resample` escala el WCS con la imagen. Con (X, Y) el
píxel FITS, ancho × alto los de `resultado.fit` y la vista en píxeles CSS de la imagen:

    x = (X − 0,5) · ancho_vista / ancho        y = (alto − Y + 0,5) · alto_vista / alto

Las ediciones (E10, E11) no recortan ni giran, así que `vista.jpg` editada sigue valiendo.

### El cálculo: `anotaciones.js`

- `calcularAnotaciones(wcs, {tamano, vista, idioma})` devuelve los tramos de las líneas y los
  objetos que caen en la foto, en píxeles de la vista. Las líneas salen de
  `constellations.csv` de Siril (763 segmentos), que `tools/objetos-cielo.py` añade ahora a
  `objetos-cielo.js` como `LINEAS`, junto con la magnitud y el diámetro de cada objeto. Cada
  segmento se recorre por el círculo máximo cada 0,25°, porque con 90° de campo las rectas del
  cielo se curvan en la foto.
- Solo se proyecta lo que está a menos de la esquina más lejana (+15 %) del centro: el polinomio
  SIP no vale lejos de la imagen. Cada punto se comprueba ida y vuelta (cielo → píxel → cielo)
  para descartar los pliegues del polinomio.
- `colocarEtiquetas`: primero las constelaciones, luego los objetos y las estrellas por brillo.
  La que tapa a otra más importante no sale. Se recalcula con cada zoom, así que al acercarse
  aparecen más.
- Se dibuja en un `canvas` del tamaño del marco, en píxeles de la pantalla: las líneas y las
  letras no engordan con el zoom, y el dibujo se recorta a la foto. En modo rojo, el filtro rojo
  también le llega al canvas.
- Si `resultado.fit` cambió después de resolver (o su tamaño no coincide), no anota y lo dice.
- De paso: en el móvil, desde G2b los tres botones de la cabecera del visor (Editar, Exportar,
  Astrometría) tapaban el nombre del proyecto. Ahora, por debajo de 600 px, van en su propia fila.

### Pruebas

- 6 pruebas unitarias × 2 (`anotaciones.prueba.js`), con la cabecera real de Siril de la cámara
  principal. Cubren el paso FITS → vista, los objetos donde dice el WCS, el norte arriba y el
  este a la izquierda, las líneas por Betelgeuse, el inglés, un campo de tele sin SIP, nada en
  las antípodas y las etiquetas sin taparse.
- En `tools/test-astrometria-web.sh`, con el motor real, tras resolver desde la pantalla:
  - Siril hace `vista.jpg` como al procesar, reducida a 1000 × 750.
  - El visor anota 32 etiquetas.
  - Las 13 estrellas con nombre de magnitud < 2,5 caen sobre las de la imagen: error mediano de
    0,07 px y peor de 0,5 px. Con la `y` sin invertir no coincidiría ninguna.
  - Apagar las tres capas limpia la foto, y eso se recuerda al recargar.
- Capturas del visor anotado en los cuatro modos, y en inglés.

## Pendiente
- Fotos de 4000 × 3000: la distorsión en píxeles se duplica; quizá resolver a mitad de
  tamaño y escalar el WCS.
- El gran angular (0,6×, 120° de campo) no está probado: la proyección gnómica de la foto
  entera se estira mucho en los bordes.
- Tocar un objeto anotado para ver su ficha (nombre completo, tipo, magnitud).
- NGC e IC más allá de los 18 «otros»: Siril tiene los catálogos (`ngc.csv`, `ic.csv`), pero
  son miles; habría que elegir por brillo y tamaño.
