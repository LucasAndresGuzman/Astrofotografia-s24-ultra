# E9 · Visor

Plan: «Zoom y desplazamiento con gestos; vista previa estirada». Hecho cuando: «Prueba de
gestos pasa».

## Qué hace

`#/visor/<id>` (`web/app/vista-visor.js`) muestra el resultado de un proyecto: `vista.jpg`,
el resultado estirado por Siril al procesar (E8: `autostretch` + `savejpg`).

- **Cómo se llega**:
  - desde el resultado del procesado: tocando la imagen o con «Ver en grande»;
  - desde la pantalla del proyecto: «Ver resultado» sale cuando el proyecto ya tiene
    `vista.jpg`.
  - Sin resultado, el visor lo explica y lleva a Procesar.
- **Gestos**:
  - **pellizcar** con dos dedos acerca y aleja; el punto de la imagen que está entre los
    dedos los sigue aunque se muevan;
  - **arrastrar** con un dedo o con el ratón;
  - **doble toque** o doble clic: de la imagen entera a 1:1 en ese punto, y vuelta;
  - **rueda** del ratón, o pellizco del panel táctil: acerca bajo el puntero;
  - **teclado** con el foco en la imagen: `+` y `−`, `0` (entera), `1` (1:1) y flechas;
  - botones −, +, Ajustar y 1:1, con el zoom en %.
- **El porcentaje es respecto al resultado original y a píxeles del dispositivo**:
  - 100 % es un píxel del FITS por píxel de la pantalla. En el Galaxy (3 píxeles por px CSS)
    eso es más zoom del que parece, que es lo útil para mirar la forma de las estrellas;
  - el tamaño original sale de la cabecera de `resultado.fit`.
- **Límites**:
  - de «la imagen entera» a 800 %;
  - no se puede arrastrar hasta dejar hueco;
  - si la imagen es más pequeña que el marco en un eje, se centra en ese eje;
  - el doble toque va a 1:1, o al doble de «entera» si 1:1 se vería más pequeño;
  - desde 200 % los píxeles se ven como cuadrados (`image-rendering: pixelated`).
- **Vista previa más grande**: la vista previa del procesado sube de 2048 a **4096 px** de
  lado mayor. Una foto de 12 MP del Galaxy (4000×3000) se ve a 1:1 con sus píxeles reales;
  una de 50 MP se reduce.
- La cuenta (`web/app/encuadre.js`) no usa el DOM: `Encuadre` (ajustar, `zoomEn` con punto
  fijo, `colocar` para el pellizco, `mover`, `alternar`, `limitar`, girar el móvil) y
  `esDobleToque`. La pantalla solo traduce los pointer events y pinta con `transform`.
  `touch-action: none` en el marco evita el zoom y el scroll propios del navegador.

## Pruebas

- **Gestos de verdad en el navegador** (`tools/capturas-web.sh`, motor simulado, 2 vistas
  × 2 temas):
  - **Móvil**, con toques reales de Chromium (`Input.dispatchTouchEvent` de CDP, que llegan
    como pointer events táctiles, como en el teléfono):
    - pellizco ×3 moviendo a la vez los dedos: escala ×3 y el punto entre los dedos queda
      a menos de 0,5 px;
    - arrastre con un dedo: la imagen se mueve lo mismo que el dedo;
    - arrastre largo: se para en el borde;
    - doble toque: a entera y luego a 100 % en el punto tocado;
    - dos toques lejos no son doble toque.
  - **Escritorio**:
    - rueda: ×e^0,6 bajo el puntero, con el punto fijo;
    - arrastre con el ratón;
    - doble clic: a entera y luego al doble;
    - topes de 800 % y de imagen entera.
  - **Los dos**: botones y teclado; el visor sin resultado; «Ver resultado» en el proyecto.
  - Capturas `visor-ajustado`, `visor-zoom` (1:1, en el modo rojo sin verde ni azul) y
    `visor-vacio`: 96 capturas (12 nuevas). Cambian también las del resultado del
    procesado («Ver en grande»).
  - El motor simulado escribe ahora `resultado.fit` (con cabecera de 1200×800) y
    `vista.jpg` en el OPFS de verdad, como el wasm, para que el visor los lea de ahí.
  - `SOLO=movil-oscuro tools/capturas-web.sh` corre una sola combinación (para depurar).
- **Pruebas unitarias** (`web/pruebas/encuadre.prueba.js`, en `tools/test-proyectos.sh`,
  Node y Chromium): 11 casos:
  - ajustada y centrada;
  - punto fijo al hacer zoom;
  - límites;
  - bordes;
  - pellizco que se desplaza;
  - doble toque: a 100 % y al doble;
  - tiempo y distancia del doble toque;
  - porcentaje con vista previa reducida y dpr 3;
  - girar el móvil.
- **Con el motor real** (`tools/test-procesado-web.sh`): tras procesar el proyecto
  sintético se abre el visor.
  - Comprueba «240×160 px», leído del FITS.
  - Hace un doble toque con `touchscreen.tap`, que pasa al doble porque la imagen es
    pequeña.
  - Comprueba que dos toques separados 600 ms no hacen zoom. Esto solo se puede probar
    aquí: en las capturas el reloj de la página está parado.

## Lo que se aprendió

- El reloj fijo de Playwright (`clock.setFixedTime`, que usan las capturas para que los
  tiempos salgan siempre igual) para también `setTimeout`, `requestAnimationFrame` y el
  `timeStamp` de los eventos de la página. Por eso la prueba espera desde Node y no desde
  la página. Por eso también la regla del tiempo del doble toque está en una función pura,
  probada aparte.

## Pendiente

- Probar los gestos en el Galaxy (👤).
- Visor de las tomas sueltas (ahora solo el resultado) y comparar antes y después de editar
  (E10–E11).
