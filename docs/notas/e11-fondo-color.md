# E11 · Edición 2: fondo y color

Plan: «Extracción de gradiente, saturación y curvas». Hecho cuando: «Ídem» (resultado igual al
de siril-cli con los mismos valores).

## Qué hace

La pantalla de edición de E10 (`#/editar/<id>`) tiene ahora cuatro pasos, que se aplican en este
orden sobre `resultado.fit` (lineal):

| Paso | Controles | Comando de Siril |
|---|---|---|
| **Fondo** (antes de estirar) | No quitar (por defecto) · Automático: suavidad del modelo 1…10 (5) · Polinomio: grado 1…4 (1), muestras por línea (20), tolerancia en MAD (1) | `subsky -auto -scale=E -simplified -degree=2` (lo de `-simplified`, desde I3) · `subsky grado -samples=N -tolerance=T` |
| **Estirado** (E10) | Automático, asinh o GHT | `autostretch` · `asinh` · `ght` |
| **Color** | Saturación −1…1 (0), proteger el fondo 0…2 (1) | `satu cantidad umbral` |
| **Curvas** | Sombras, medios tonos y luces (y en x = 0,25, 0,5 y 0,75; los extremos 0,0 y 1,1 quedan fijos); canal RGB, luminancia o saturación | `curves [-channel=l\|s] 0,0 0.25,y 0.5,y 0.75,y 1,1` |

- Fondo, color y curvas en su valor neutro no dan ningún comando: con los valores por defecto
  la edición es la misma de E10.
- Los rangos son los de Siril (`subsky`: escala en [1, 10], grado del polinomio en [1, 4];
  `satu`: los de su herramienta gráfica). Lo que Siril rechazaría falla antes, en `edicion.js`.
- La curva se dibuja (SVG) con la misma interpolación que Siril (spline cúbico natural,
  copiado de `curve_transform.c`) y se mueve al arrastrar, sin esperar a la vista previa.
- «Valores por defecto» en estirado, color y curvas; «Aplicar», los comandos y la descarga
  pasan a una tarjeta propia al final.
- `edicion.json` pasa a la versión 2 (`metodos` y `valores` por paso); la versión 1 de E10 se
  sigue leyendo. El visor resume los pasos: «editado (GHT + fondo + color + curvas)», en una
  línea con «…» si no cabe; el detalle, al pasar el ratón.
- Los ids de los controles son `editar-<paso>-<parámetro>`. Los del estirado siguen siendo los
  de E10 (`editar-<parámetro>`), y por eso las tarjetas se llaman `editar-paso-<paso>`: una
  tarjeta `editar-fondo` chocaba con el deslizador «fondo» del automático (lo encontraron las
  capturas).

## Parche 0012: comando `curves` y `satu` síncrono

Siril solo tiene las curvas en la interfaz gráfica, que en la app no existe (sin GTK). El parche
añade el comando

    curves [-algo=cubic|linear|akima] [-channel=rgbk|r|g|b|l|c|s] x,y x,y ... [-mask]

que arma los mismos parámetros que la herramienta gráfica y llama a `apply_curve()` (motor
VeraLux de `filters/curve_transform.c`) con `generic_image_worker`, de forma síncrona. Cada
`-channel=` empieza la lista de puntos de su canal; los puntos van en [0, 1] con x creciente,
al menos 2 por canal. Rechaza puntos mal escritos, fuera de rango, desordenados, canales
desconocidos o repetidos (probado con siril-cli).

`process_satu()` tenía el mismo fallo que `asinh` (0010): lanzaba el trabajo en otro hilo y leía
`args->retval` enseguida. Ahora llama al trabajo directamente.

`subsky` no necesitó cambios.

## Pruebas

- **Hecho cuando** (`tools/test-edicion-web.sh`, motor wasm real en Chromium contra siril-cli):
  a los 5 casos de E10 se suman 5 de E11, encadenados como en la pantalla: fondo automático;
  polinomio de grado 2 con saturación; curvas RGB; curvas de saturación; y los cuatro pasos
  juntos (fondo automático, GHT, saturación y curvas en luminancia). **Los 10 casos son
  idénticos píxel a píxel** (tolerancia 1e-6). Contrapruebas: asinh y GHT se distinguen, y con
  y sin quitar el fondo también.
- Con siril-cli, sobre la imagen sintética (gradiente de 0,027 a la izquierda y 0,034 a la
  derecha en verde): tras `subsky -auto` queda 0,0304 y 0,0306; con el polinomio, 0,0312 y
  0,0316.
- **Pruebas unitarias** (`edicion.prueba.js`, Node y Chromium): 13 casos (5 nuevos): comandos
  y rangos del fondo, color y curvas, valores neutros sin comando, la interpolación (pasa por
  los puntos, neutra en la diagonal, siempre en [0, 1]), orden de los pasos, resumen, lo
  guardado por E10 y la ida y vuelta de todos los deslizadores. Encontraron que un canal de
  curvas inválido no fallaba si la curva era neutra.
- **Capturas** (`tools/capturas-web.sh`): `editar-color` (la pantalla entera con los cuatro
  pasos) y `visor-editado` en las 4 combinaciones: 112 capturas (8 nuevas). El flujo comprueba
  el orden de los comandos, los valores, los puntos de la curva dibujada, el texto al aplicar,
  `edicion.json` v2, el visor y recargar. Si la prueba se corta, ahora también se muestran los
  errores de JavaScript de la página (`PILA=1`: con la pila).

## Pendiente

- Probarlo en el Galaxy (👤): sobre todo el tiempo de `subsky` en la vista previa y al aplicar a
  50 MP.
- Más adelante: puntos de curva libres (arrastrar en el dibujo), quitar el verde (`rmgreen`) y
  ver antes y después.
