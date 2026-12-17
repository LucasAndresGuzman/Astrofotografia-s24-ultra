# E10 · Edición 1: estirado

Plan: «Autostretch, asinh y GHT con deslizadores y vista previa con retardo». Hecho cuando:
«Resultado igual al de siril-cli con los mismos valores».

## Qué hace

`#/editar/<id>` (`web/app/vista-editar.js`) estira el resultado lineal del proyecto
(`resultado.fit`) con los comandos de Siril, con deslizadores y una vista previa que se
recalcula al moverlos.

- **Cómo se llega**: «Editar» en la pantalla del proyecto (cuando ya hay resultado) y en el
  visor. Sin resultado, lo explica y lleva a Procesar.
- **Tres métodos** (`web/app/edicion.js`, sin DOM):

  | Método | Controles | Comando de Siril |
  |---|---|---|
  | Automático | sombras (−6…0 σ, −2,8), fondo (0,02…0,6, 0,25), canales enlazados | `autostretch [-linked] sombras fondo` |
  | Asinh | fuerza (1…1000, escala logarítmica, 50), punto negro (0…0,2), luminancia | `asinh [-human] fuerza negro` |
  | GHT | fuerza D (0,1…10), concentración B (0…15), punto de simetría SP, proteger sombras LP, proteger luces HP; color: luminancia, luminancia par o por canal | `ght -D= -B= -SP= -LP= -HP= -human\|-even\|-independent` |

  - Los límites son los que acepta Siril (`src/core/command.c`): para GHT, 0 < D ≤ 10,
    0 ≤ B ≤ 15 y 0 ≤ LP ≤ SP ≤ HP ≤ 1. Al mover uno, la pantalla empuja los otros para
    que se cumpla (`ajustarGht`).
  - Los números van al comando con 6 cifras significativas y punto decimal; en pantalla
    con coma.
  - El comando exacto se ve en «Comando de Siril».
- **Vista previa con retardo**:
  - Al abrir, el resultado se reduce una vez a 1024 px de lado mayor (`resample`) y se guarda
    como `edicion-base.fit`; cada vista previa carga ese archivo, estira y escribe un JPEG.
  - Mientras se arrastra un deslizador (`input`) se espera 250 ms sin cambios; al soltarlo
    (`change`) se calcula enseguida. Si llega un cambio mientras Siril calcula, se hace uno
    solo más al terminar, con los últimos valores.
  - La vista previa queda fija arriba (sticky) mientras se mueven los controles en el móvil.
- **Aplicar**: estira `resultado.fit` a tamaño completo y lo guarda como `editado.fit`
  (el resultado lineal no se toca: se puede volver a editar desde cero), escribe `vista.jpg`
  (hasta 4096 px) para el visor y los valores en `edicion.json`. Al volver a abrir la
  edición se recuperan. El visor dice «editado (GHT)», con los valores al pasar el ratón; «Editar» va al lado del nombre para que el visor siga cabiendo en la pantalla.
- **Descargar FITS editado**: `<nombre> editado.fit`.
- Si el motor está ocupado (procesando otro proyecto), lo dice y espera; los errores de
  Siril salen con las líneas rojas del registro.

## Parches de Siril que aparecieron

Al ejecutar los mismos comandos con `siril-cli` en Linux salieron dos fallos de Siril 1.5
(en wasm no se veían porque allí los comandos ya corren en el hilo del script):

- **`0010-asinh-sincrono.patch`**: `asinh` lanzaba el trabajo en otro hilo y leía
  `args->retval` después de que el hilo liberara `args`. El script decía «succeeded» y
  luego «failed» y se paraba. Ahora llama al trabajo directamente y usa su valor de vuelta.
- **`0011-ght-historial.patch`**: `ght` leía los parámetros para el historial después de
  que el trabajo los liberara; `siril-cli` abortaba con «buffer overflow detected». Ahora
  copia los parámetros antes.

Desde este bloque, **`tools/build-siril-linux.sh` compila la fuente con todos los parches
de `native/patches/`** (copia parcheada en `build/siril-src-linux`, como hace el build de
wasm), para que la referencia y la app ejecuten el mismo código. Necesita `rsync`.

## Pruebas

- **Hecho cuando** (`tools/test-edicion-web.sh`, motor wasm real en Chromium contra
  `siril-cli`):
  - `tools/edicion-siril.py lineal` fabrica un FITS lineal RGB de 320×200 (fondo distinto
    por canal, gradiente, nebulosa, estrellas de colores y ruido).
  - La página crea un proyecto con ese `resultado.fit`, abre la edición, mueve los
    deslizadores como una persona y aplica 5 casos: automático por defecto, automático por
    canales con otros valores, asinh, GHT por canal y GHT en luminancia. Descarga cada
    `editado.fit`.
  - El mismo comando, leído de la pantalla, se ejecuta con `siril-cli` en un `.ssf`.
  - `tools/edicion-siril.py comparar`: **los 5 casos son idénticos píxel a píxel**
    (tolerancia 1e-6). Contraprueba: asinh de la página y GHT de siril-cli se distinguen.
  - Retardo: 11 movimientos seguidos del deslizador producen **una** vista previa.
- Antes de la prueba en la página se comparó el motor wasm en Node con `siril-cli` en la
  misma imagen: automático y GHT idénticos; asinh con diferencias de 1 ULP (6e-8) en 87 de
  192 000 valores (otra libm). En la página, los 5 casos salieron idénticos.
- **Pruebas unitarias** (`web/pruebas/edicion.prueba.js`, en `tools/test-proyectos.sh`,
  Node y Chromium): 8 casos: los comandos de los tres métodos con sus valores por defecto,
  formato de números, rangos de Siril (lo que Siril rechazaría falla antes), LP ≤ SP ≤ HP,
  deslizadores lineal y logarítmico ida y vuelta, edición completa y resumen.
- **Capturas** (`tools/capturas-web.sh`, motor simulado, 2 vistas × 2 temas):
  `editar-asinh` y `editar-ght` (104 capturas, 8 nuevas). El flujo comprueba valores por
  defecto, el comando que sale de cada deslizador, que LP empuja a SP, un error de Siril y
  que se va al cambiar, aplicar (líneas, `edicion.json`, descarga), el visor y recargar. El
  motor simulado aclara el JPEG según el estirado, para que la vista previa cambie.

## Pendiente

- Probarlo en el Galaxy con un resultado real (👤): sobre todo el tiempo de la vista
  previa con una imagen de 50 MP reducida a 1024 px.
- Comparar antes y después en el visor; histograma.
- E11: extracción de gradiente, saturación y curvas, encadenados después del estirado
  (`comandosEdicion` ya recibe un objeto para añadirlos).
