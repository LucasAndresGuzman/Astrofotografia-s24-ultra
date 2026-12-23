# H3 · S Pen

Objetivo del plan: puntos de muestra del fondo y máscaras con el lápiz, con vista flotante.
Hecho cuando: prueba de entrada tipo lápiz.

Partido en dos: **H3a** (esta nota), los puntos del fondo; **H3b**, pendiente, las máscaras pintadas.

## H3a · Puntos del fondo a mano

### Motor: parche 0017

Siril ya calculaba el fondo con puntos elegidos a mano, pero solo desde su interfaz gráfica o desde
Python. El parche añade la opción a `subsky`:

```
subsky { -rbf [-smooth=] | grado } -points=x,y;x,y;…
```

- `x` e `y` van de 0 a 1, desde la esquina de arriba a la izquierda. Así sirven igual en la vista
  previa reducida y en la imagen entera.
- Cada punto es una muestra de 25×25 px. Los que caen pegados al borde se corren hacia dentro y los
  repetidos cuentan una vez.
- Mínimo: 3 puntos con `-rbf`; 3, 6, 10 o 15 según el grado del polinomio. Con menos, el comando falla.

Comprobado en siril-cli con un degradado conocido de 0,050 de amplitud: queda en 0,002 con `-rbf` y en
0,00003 con el plano. Contraprueba de la orientación: un punto sobre la mancha de la imagen estropea
el resultado (0,107); el mismo punto reflejado de arriba abajo, no (0,002).

### Editar: Fondo › «A mano»

| Gesto | Qué hace |
|---|---|
| Tocar un sitio libre | pone un punto (hasta 100) |
| Arrastrar un punto | lo mueve |
| Tocar un punto | lo quita |
| Botón del lápiz (o derecho del ratón) y pasar por encima | borra |
| Lápiz en el aire, sin tocar | sale la lupa |

- **Lupa** (la vista flotante): amplía 4 veces lo que hay bajo la punta y dibuja el cuadrado que mide
  Siril. Sale arriba a la izquierda de la punta, o al otro lado si no cabe. Con el dedo aparece al tocar.
- **Palma**: durante 0,7 s después de ver el lápiz, los dedos no cuentan.
- **Forma del fondo**: Flexible (`-rbf`, con suavidad), Plano (grado 1) o Curvo (grado 2, 6 puntos).
- «Repartir 12 puntos» da una base para quitar los que caigan sobre el objeto.
- Cada gesto es un paso de Deshacer. Con pocos puntos el fondo se deja como está, y se dice.

La capa está en `web/app/puntos-fondo.js`; el comando, en `edicion.js`.

La muestra mide 25 px de la imagen que se procesa: en la vista previa abarca más cielo que al aplicar.
Por eso el resultado puede diferir un poco de la vista previa si hay estrellas junto a un punto.

### Fallos que aparecieron

- El cartel «Calculando…» se quedaba con los toques de la esquina de la foto: se perdían puntos si se
  tocaba deprisa.
- Al abrir Editar, los controles anteriores se podían tocar unos milisegundos antes de que cargara el
  proyecto. El cambio se perdía o, viniendo de otro proyecto, se guardaba en este. Ahora esperan
  bloqueados (`inert`).

## Prueba

- `tools/capturas-web.sh` (motor simulado, 5 combinaciones): eventos de puntero de tipo `pen` por CDP
  (`Input.dispatchMouseEvent`): lápiz en el aire, tocar, arrastrar, borrar con el botón y palma, más
  ratón, Deshacer y volver a la pantalla.
- `tools/test-edicion-web.sh` (motor real): cinco puntos puestos con el lápiz simulado; el FITS
  aplicado es idéntico al de siril-cli con el mismo comando.
- `web/pruebas/puntos-fondo.prueba.js`: las cuentas de la capa y de la lupa.

Sin probar: un S Pen de verdad (👤). Mirar sobre todo si la lupa sale al acercarlo, si su botón borra y
si la palma no pone puntos.
