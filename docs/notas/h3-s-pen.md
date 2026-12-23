# H3 · S Pen

Objetivo del plan: puntos de muestra del fondo y máscaras con el lápiz, con vista flotante.
Hecho cuando: prueba de entrada tipo lápiz.

Partido en dos: **H3a**, los puntos del fondo; **H3b**, la zona pintada.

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

## H3b · Zona pintada

Un paso nuevo al final de Editar: **Zona pintada** cambia el brillo, el contraste y la saturación solo
en lo que se pinta (o solo en el resto). Va aparte de Color y Curvas, que siguen valiendo para toda la foto.

| Control | Qué hace |
|---|---|
| Pincel / Goma / Ver la foto | pinta, borra o quita la capa para mirar |
| Presión del lápiz | de la mitad a una vez y media el tamaño elegido |
| Botón del lápiz | borra mientras se aprieta |
| Lápiz en el aire | enseña el tamaño del pincel y, si es fino, la lupa |
| Borde suave | cuánto se funde la zona con el resto |
| En lo pintado / En el resto | dónde se aplica |

El tinte verde se quita al mover un ajuste, para ver el resultado, y vuelve al acercar el lápiz.

### Cómo funciona

- Se guardan los **trazos**, no los píxeles (`edicion.json`), así que Deshacer va trazo a trazo.
- `web/app/mascara.js` dibuja la máscara al tamaño de la vista previa y la amplía al aplicar: la zona es
  la misma en los dos casos. Con una foto de 50 MP, ampliarla tarda 0,3 s en la computadora de pruebas.
- Se escribe como `edicion-mascara.fit` (8 bits) y Siril la usa así:

```
mask_from_channel -channel=0 -bitdepth=8 -filename=edicion-mascara.fit [-invert]
curves … -mask
satu … 0 -mask
clear_mask
```

- **Parche 0018**: Siril reservaba ocho veces la memoria que usa la máscara (400 MB en vez de 50 con
  una foto de 50 MP).

### Fallo del motor que apareció

`FS.writeFile` de Emscripten (WasmFS), sobre OPFS, no reemplaza el archivo: escribe a continuación de lo
que hubiera, y lo deja abierto, con lo que después no se puede borrar. Siril leía siempre la primera
máscara. El motor escribe ahora con `open`, `write` y `close`.

También afectaba a **Apilar** desde W11b: al elegir fotos por segunda vez quedaban en el disco las de
antes, y las de igual nombre se escribían dobles. Proyectos no pasa por ahí.

La primera versión de la prueba no lo vio: siril-cli usaba la misma máscara vieja y todo salía
«idéntico». Ahora la prueba comprueba además que la máscara sea la de los trazos guardados.

### Prueba

- `tools/capturas-web.sh`: con el lápiz simulado, anillo, tinte, presión, goma, botón, palma, Deshacer,
  una sola capa a la vez con los puntos del fondo, y volver a la pantalla.
- `tools/test-edicion-web.sh` (motor real): un trazo de lápiz, dentro y fuera. El FITS es idéntico al de
  siril-cli, y fuera de la máscara no cambia ni un píxel.
- `tools/test-pagina-web.sh`: elegir otras fotos en Apilar sustituye las de antes.
- `web/pruebas/mascara.prueba.js`: las cuentas de la máscara.

## Sin probar

Un S Pen de verdad (👤): si la lupa sale al acercarlo, si su botón borra, si la palma no toca nada y si la
presión se siente bien.
