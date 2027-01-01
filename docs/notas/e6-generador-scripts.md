# E6 · Generador de scripts de Siril

Plan: «Módulo JavaScript que construye la secuencia de comandos de Siril según las opciones
elegidas». Hecho cuando: «12 casos de prueba con el script esperado».

## Qué hace (`web/app/script-siril.js`)

`generarScript(opciones)` recibe cuántas tomas hay de cada tipo y las opciones de procesado.
Devuelve:

- `pasos`: `[{id, titulo, comandos}]`, para que la pantalla de procesado (E8) los muestre y
  ejecute uno a uno con el motor;
- `texto`: el mismo script como archivo `.ssf`, con comentarios, para `siril-cli`;
- `comandos`: todas las líneas seguidas;
- `avisos`: lo que conviene decir al usuario, por ejemplo «planas sin bias» o «solo 1 toma
  de oscuras»;
- `resultado` (`resultado.fit`) y `rechazo` (el rechazo elegido).

Los pasos posibles son `ajustes`, `bias`, `planas`, `oscuras`, `luces`, `calibrar`,
`alinear`, `apilar` y `resultado`. Solo aparecen los que hacen falta.

La estructura es la de los scripts oficiales de Siril (`siril/scripts/OSC_Preprocessing.ssf`
y `Mono_Preprocessing.ssf`). Con todas las tomas, el script coincide con el oficial línea a
línea; solo cambian `rej 3 3` por `rej w 3 3` (es lo mismo: winsorizado es el rechazo por
defecto de `stack`) y el nombre del resultado.

- Trabaja en la carpeta del proyecto de E2: `lights/`, `darks/`, `flats/` y `biases/`.
  Los intermedios van a `process/` y los maestros a `masters/`.
- **Maestros**:
  - bias y oscuras se apilan sin normalizar;
  - las planas se calibran con el bias y se apilan con normalización multiplicativa;
  - con 3 tomas o más, rechazo winsorizado 3/3; con 2, media sin rechazo (Siril necesita
    al menos 2 para apilar);
  - con 1, la toma convertida es el maestro. Una sola toma convertida no es una secuencia
    para Siril, así que una plana única se calibra con `calibrate_single`. Lo encontró la
    prueba con siril-cli.
- **Sin bias**: se puede dar un offset sintético (`-bias="=2048"`) para calibrar las planas.
  Si no hay oscuras, también se usa para las luces. Sin bias ni offset, las planas se apilan
  sin calibrar y se avisa.
- **Luces**:
  - con oscuras se calibran con la oscura y no con el bias, porque la oscura ya lo lleva;
  - corrección cosmética `-cc=dark` (desactivable);
  - en color: `-cfa -debayer`, y `-equalize_cfa` si hay planas;
  - sin nada con que calibrar, `convert -debayer` directamente.
- **Alinear**:
  - por estrellas (`register`);
  - en dos pasadas (`register -2pass` + `seqapplyreg`), que permite elegir el encuadre
    (referencia, máximo, mínimo, centro de gravedad) y quedarse con las mejores por wFWHM;
  - o sin alinear.
- **Apilar**:
  - media con rechazo, mediana, suma, máximo o mínimo;
  - normalización `addscale` y `-output_norm`, más `-rgb_equal` en color;
  - peso por ruido, wFWHM o número de estrellas;
  - las mejores por wFWHM (`-filter-wfwhm=N%`) si no se filtraron ya al aplicar el alineado;
  - resultado de 32 bits.
- **Rechazo automático** según el número de tomas que se apilan, siguiendo las
  recomendaciones del manual de Siril: hasta 6, percentil (0,2/0,1); hasta 14, sigma (3/3);
  hasta 49, winsorizado (3/3); desde 50, GESD (0,3/0,05); con 2, sin rechazo. También se
  puede elegir a mano con sus umbrales. (Cambiado en E18c: percentil hasta 5 y winsorizado de 6 a 49,
  porque sigma no descartaba nada con pocas tomas.) Los valores por defecto son los del comando `stack`
  y las preferencias de Siril (`settings.c`; ajuste lineal 5/5).
- **Las mejores N %**: Siril se queda con `floor(N·(n−1)/100) + 1` tomas
  (`sequence_filtering.c`), no con `floor(N·n/100)`. El generador usa la misma cuenta para
  el título del paso y para elegir el rechazo. Se vio en el registro de siril-cli: 5 de 6
  con el 80 %.
- **Resultado**: `../<salida>` y, como en los scripts oficiales, `mirrorx -bottomup` para
  guardarlo de abajo arriba (desactivable).
- `setcpu` y `setmem` al principio si se dan hilos y memoria (lo usará E13).
- **Validación**:
  - opciones desconocidas;
  - valores fuera de rango (offset, umbrales, porcentaje, hilos, memoria);
  - carpetas o nombres con espacios o `..`;
  - combinaciones que Siril ignoraría en silencio: peso o rechazo sin media, encuadre sin
    dos pasadas, filtrar o pesar por estrellas sin alinear, GESD con 2 tomas.
  - Cada error es un `ErrorScript` con `codigo`.

## La página de apilar (W10) ya lo usa

`app.js` ya no escribe los comandos a mano: pide `generarScript` con solo luces y ejecuta
sus pasos.

- Con 20 tomas monocromas el script es el mismo de W8/W10, y la prueba W10 da **métricas
  idénticas a W8** con el motor wasm real.
- Cambia para mejor con pocas fotos: el rechazo se elige por número de tomas.
- En color se añade `-rgb_equal`, como en el script oficial.

## Comprobación

- **Pruebas unitarias** (`web/pruebas/script-siril.prueba.js`, 13 casos, en Node y en
  Chromium con `tools/test-proyectos.sh`). Cada caso compara el script con el esperado línea
  a línea:
  - solo luces en color y en mono;
  - todo en color (el oficial) y en mono;
  - offset sin bias;
  - planas sin bias;
  - planas y bias sin oscuras;
  - maestros de 1 y 2 tomas;
  - tabla del rechazo automático y umbrales a mano;
  - dos pasadas con encuadre y filtro;
  - mediana, suma y sin alinear;
  - setcpu/setmem;
  - 15 errores.
  - Contraprueba: cambiando el orden de `-cc=dark` o el redondeo de las mejores fallan 5
    casos.
- **Con Siril de verdad** (`tools/test-scripts-siril.sh`, también en la integración continua
  de Linux):
  - `tools/tomas-calibracion.py` genera proyectos sintéticos con offset, corriente oscura,
    píxeles calientes, respuesta por píxel y viñeteo fuerte, en mono o Bayer RGGB;
  - `tools/script-siril.mjs` escribe el script y siril-cli lo ejecuta;
  - se mide el viñeteo que queda: (fondo del centro − esquinas) / (percentil 99,9 − fondo).
  - Resultados:

    | Caso | Viñeteo que queda |
    |---|---|
    | mono completo | 0,0002 |
    | color con offset, 2 oscuras, dos pasadas, encuadre máximo (246×166), el 80 % y peso wFWHM | 0,0003 |
    | color con maestros de 1 toma y mediana | 0,0002 |
    | mono sin alinear, con suma | −0,0015 |
    | **contraprueba sin calibrar** | 0,0224 |

  - En el registro de Siril se ve que cada opción se aplica: offset sintético de 1000,
    5 imágenes filtradas, rechazo percentil 0,2/0,1, peso wFWHM, RGB igualado, setcpu y
    setmem.
- W10 (motor wasm, métricas idénticas a W8), W12 (sitio como en Pages) y las 68 capturas de
  la interfaz siguen pasando.

## Pendiente

- Usar maestros guardados (biblioteca de oscuras y bias) en vez de rehacerlos en cada
  proyecto.
- Drizzle (`-drizzle`) y el borrado de intermedios (E13).
- La pantalla de procesado que ejecuta los pasos es E8.
