# H1 · Pantallas grandes y DeX

Objetivo del plan: diseños adaptativos por tamaño de ventana, con paneles como en escritorio.
Hecho cuando: capturas en móvil, tableta y escritorio.

La interfaz es una sola (HTML, para la web y la app), así que el diseño se adapta con CSS y por
el **ancho de la ventana**, no por el dispositivo: en DeX la ventana se cambia de tamaño
arrastrando y el diseño la sigue sin recargar. Antes, cualquier pantalla usaba una columna de
760 px en el centro.

| Ancho de la ventana | Diseño |
|---|---|
| < 700 px (móvil vertical) | una columna, navegación abajo; **no cambia** |
| 700–839 px (tableta vertical) | una columna, navegación en la cabecera; no cambia |
| ≥ 840 px (tableta apaisada, DeX, escritorio, móvil apaisado) | paneles lado a lado |
| ≥ 1300 px | además, Ajustes en tres columnas |

## Los paneles, por pantalla

- **Editar**: la vista previa grande a la izquierda, siempre a la vista, y los controles en un
  panel a la derecha. «Aplicar» queda pegado abajo del panel si la ventana mide 700 px de alto o
  más. En el HTML, los controles van ahora dentro de `.panel-edicion`.
- **Visor**: la imagen llena la ventana; zoom y capas en una fila debajo. En el móvil apaisado
  (menos de 500 px de alto), los botones van a la derecha de la imagen.
- **Un proyecto**: datos e importar a la izquierda, tomas a la derecha. Sin tomas todavía, el
  panel grande es el de importar (la lista para revisar usa el ancho de su tarjeta, con
  `@container`). El texto «impórtalas abajo» ya no valía: ahora nombra la tarjeta.
- **Procesar** y **Apilar**: opciones y pasos en dos paneles; al terminar, el resultado ocupa el
  grande (`:has(#…resultado:not([hidden]))`).
- **Astrometría**: el centro a la izquierda; cámara y resolver a la derecha.
- **Proyectos**: rejilla de tarjetas. **Ajustes**: dos o tres columnas. **Exportar**: una columna.

El orden del HTML no cambia (tabulador y lectores de pantalla). Usa `:has()` y `@container`
(Chrome 105, Samsung Internet 20, Safari 16, Firefox 121); un navegador más viejo muestra las
tarjetas menos bien colocadas, pero todas.

## Prueba

`tools/capturas-web.sh` (también en CI, sin comparar):
- forma nueva **`tableta`** (1280×800, táctil, tema oscuro): el recorrido entero, con los gestos;
- **tamaños de ventana**, al final del escritorio oscuro: DeX a pantalla completa (1920×1080),
  ventana de DeX (1000×700), tableta vertical (800×1280) y móvil apaisado (915×412). En las 9
  pantallas, nada se sale de su tarjeta ni de la ventana. Además: el proyecto en dos paneles; el
  resultado en el panel grande; en el visor, el marco ocupa entre la mitad y dos tercios de la
  ventana y los botones se ven sin desplazar; en Editar, con el último control a la vista, la
  vista previa sigue entera;
- 292 capturas de referencia (eran 227). Las del móvil vertical quedan igual, salvo las que
  llevan el texto cambiado.

Mirar las capturas encontró tres defectos que las comprobaciones no veían (el resultado de
Procesar en la columna estrecha, el panel vacío sin tomas y el visor muy bajo en el móvil
apaisado); los tres tienen ahora la suya.

Las cinco combinaciones de forma y tema corren a la vez, cada una en su navegador
(`PARALELO`, por defecto los núcleos): 80 s en total. `SOLO="tableta-oscuro"` corre las que se
le digan.

**Hecho cuando: capturas en móvil, tableta y escritorio.** Cumplido.

## Un fallo encontrado de paso: cancelar justo al acabar un paso

En Apilar y en Procesar, si se pulsaba «Cancelar» cuando el comando en marcha ya acababa, Siril
respondía «ok» y la página seguía con el siguiente hasta el final. Apareció en
`test-pagina-web.sh` al correr varias pruebas a la vez. Ahora, tras cada comando se mira si se
pidió cancelar, también cuando salió bien (Editar ya lo hacía). El motor simulado tiene
`cancelarTarde()` para probarlo siempre; sin el arreglo, las dos comprobaciones fallan.

## Pendiente

- 👤 Probarlo en DeX de verdad: abrir la página en Chrome o Samsung Internet y cambiar el tamaño
  de la ventana. En la nube solo se simula el tamaño.
- En la app Android (etapa D, en pausa): que la actividad acepte cambios de tamaño sin
  reiniciarse (`resizeableActivity`, `configChanges`), para no perder un procesado en curso.
