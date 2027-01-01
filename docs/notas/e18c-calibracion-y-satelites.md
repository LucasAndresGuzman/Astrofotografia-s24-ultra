# E18c · Fotos de calibración, y lo que enseñaron las primeras fotos reales

Ocho fotos JPEG reales del cielo, hechas con el Galaxy, y la pregunta del usuario: cómo añadir
oscuras (*darks*), planas (*flats*) y bias para quitar el ruido del calor. Las fotos no están en el
repositorio: aquí solo van las medidas.

## Calibración a la vista

ASTRO ya calibraba desde E6, pero había que saberlo: las fotos se importaban todas juntas y se marcaba el tipo una
a una. Ahora, en el proyecto, debajo de «Elegir fotos», está **Fotos de calibración**: qué corrige
cada clase, cómo se hace y un botón para cada una (Añadir oscuras, planas o bias). Lo elegido con ese botón entra ya
con su tipo, diga lo que diga el nombre. Al procesar no hay que hacer nada más.

Con fotos JPEG y calibración, Procesar avisa de que corrige poco: el móvil ya tocó el ruido, el
brillo y el color, y restar una oscura deja de ser exacto.

### Cuánto ayuda

Simulación, no fotos del Galaxy: sensor Bayer de 600×400 con ruido de lectura y de fotones, señal térmica
distinta en cada píxel, 0,2 % de píxeles calientes y esquinas oscuras; 20 luces que se van moviendo y
15 tomas de cada clase, con el script de la app en siril-cli. En % del brillo de las estrellas:

| | grano | manchas (8×8 px) | caída a las esquinas |
|---|---|---|---|
| solo luces | 0,494 | 0,182 | 11,6 |
| + oscuras | 0,295 | 0,089 | 11,4 |
| + planas y bias | 0,500 | 0,182 | −2,2 |
| + todo | 0,295 | 0,076 | 0,0 |

Las oscuras quitan el 40 % del grano y las planas, las esquinas oscuras. Planas sin oscuras
corrigen de más, porque la señal térmica no es luz. En el Galaxy el beneficio dependerá del calor y
de la exposición: falta medirlo con DNG reales.

## El alineado no se toca

Las ocho se alinearon (82–114 estrellas). El error medio en estrellas brillantes es de 0,28 px, y quitando el
ruido de medir cada estrella no queda error sistemático, ni en el centro ni en las esquinas.
Con transformaciones más simples (semejanza, afín) empeora a 1,1–1,2 px, y buscar más estrellas no
mejora. El usuario lo da por bueno: se queda como está.

Las fotos tenían ocho tamaños distintos (recortadas a mano) y una estaba además reducida. Para
alinear no importa, pero para calibrar sí: oscuras y planas tienen que coincidir píxel a píxel. De
ahí el «sin recortar» de los textos y del error de tamaños.

## Fallos que salieron

**Satélites con 6 a 14 fotos.** El rechazo automático seguía el manual de Siril: sigma de 7 a 14
tomas. Pero con pocas, un valor suelto infla la propia desviación y nunca pasa de 3 sigma: con las
8 fotos reales descartaba el 0,000 % de los píxeles. Un trazo de 6 veces el ruido en una sola toma, % que queda:

| tomas | percentil | sigma 3 | winsorizado 3 |
|---|---|---|---|
| 3–4 | 1–2 | no lo quita | no lo quita |
| 5 | 0 | no lo quita | 30 |
| 6–10 | — | 90–102 | 0–4 |
| 12–14 | — | 3–5 | 4–7 |

Regla nueva: percentil hasta 5, winsorizado de 6 a 49, GESD desde 50. El ruido sube un 2 %.

**Trazas con JPEG, en blanco.** El máximo de fotos de 8 bits sale en 8 bits aunque el comando lleve
`-32b` (`stackminmax.c`), y el estirado automático lo satura: 99 % de la vista en blanco. El script
pasa ahora ese resultado a 32 bits con `pm "$resultado$"` en vez de `load resultado`.

**El plan del proyecto anterior.** Lo sacaron las pruebas nuevas, no las fotos: al pasar de un
proyecto a otro, Procesar se podía pulsar un instante con la cámara, los pasos y la carpeta del
anterior. Ahora, al abrir, no hay plan ni botón hasta tener los del proyecto nuevo. Y si se abría
Procesar con el proyecto vacío, la cámara no se volvía a deducir al añadir las fotos.

`tools/test-scripts-siril.sh` comprueba los dos primeros con siril-cli, con contraprueba para el
satélite. Ojo al añadir casos ahí: siril-cli recuerda `set16bits` de una ejecución a otra; la app
siempre manda `set16bits` o `set32bits` al empezar.

## Pendiente

- 👤 Una sesión en DNG, sin recortar, con sus oscuras (y planas y bias si se puede), para medir el
  beneficio de verdad.
- Con «Recortar» o «Conservar todo», Siril elige la foto de referencia por sus estrellas; si hay una
  reducida, puede elegirla y el resultado sale más pequeño. Solo pasa con fotos de tamaños distintos.
