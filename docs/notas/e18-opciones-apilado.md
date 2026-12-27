# E18a · Opciones de apilado en Procesar

Plan: E18 es el margen «para lo que quede pendiente». Esto quedó pendiente en E8: la pantalla
Procesar apilaba siempre con las opciones por defecto, aunque el generador de scripts (E6) ya
sabía hacer más.

## Qué hace

**Opciones de apilado**, un desplegable en la tarjeta de Procesar. Cerrado por defecto, enseña en
pocas palabras lo que se cambió («el 75 % mejor · bordes recortados»).

| Opción | Valores | Siril |
|---|---|---|
| Estrellas | **Fijas** | `register` y `stack` |
| | Trazas | sin `register`, `stack … max` |
| Fotos que se usan | **Todas**, 90 %, 75 %, 50 % | `-filter-wfwhm=N%` |
| Bordes | **Normal** | el tamaño de la toma de referencia |
| | Recortar | `register -2pass` + `seqapplyreg -framing=min` |
| | Completo | `register -2pass` + `seqapplyreg -framing=max` |
| Combinar | **Promedio**, Mediana | `rej` / `med` |
| Quitar satélites, aviones y píxeles malos | **Automático (dice cuál)** y los 8 de Siril | `rej p/s/w/l/g/a…` |

- Sin tocar nada, el script es el mismo de antes, letra por letra (hay una prueba).
- Lo que necesita dos pasadas las pone solo. Con Trazas se oculta lo que no cuenta, pero se
  recuerda por si se vuelve a Fijas. Las 432 combinaciones dan un script válido.
- Se guardan en `procesado.json`, en la carpeta del proyecto.
- El resultado dice cuántas se apilaron si no fueron todas («8 de 8 luces alineadas · 6 apiladas»).
- «Volver a lo normal» aparece solo si hay algo cambiado.

Lógica sin DOM en `web/app/apilado.js`; la pantalla, en `vista-procesar.js`.

## Qué hace cada opción de verdad

Medido con siril-cli en las 20 tomas de referencia (1200×800, giradas hasta ±1,2° y movidas hasta
±40 px), antes de escribir los textos:

| Caso | Tamaño | Tomas | Ruido (diferencia entre píxeles vecinos) |
|---|---|---|---|
| por defecto | 1200×800 | 20 | 1,15·10⁻² |
| Recortar | 1130×735 | 20 | 1,16·10⁻² |
| Completo | 1272×865, con un 2,4 % negro | 20 | 1,12·10⁻² |
| 75 % | 1200×800 | 15 | 1,26·10⁻² |
| Mediana | 1200×800, 0,6 % negro en las esquinas | 20 | 1,22·10⁻² |

Son tomas todas igual de buenas: quitar algunas solo suma ruido. Con fotos movidas o con nubes la
cuenta es otra, pero eso no está medido: por eso lo normal sigue siendo usarlas todas.

## Comprobado

- `web/pruebas/apilado.prueba.js`: 9 casos.
- `tools/capturas-web.sh`: elegir, guardar al recargar, trazas sin aviso, volver a lo normal,
  bloqueadas mientras procesa. Captura nueva `procesar-apilado`.
- `tools/test-procesado-web.sh`: el motor real vuelve a procesar el proyecto con «75 % + Recortar»
  y con «Trazas», y siril-cli repite el script que enseña la página:
  - Trazas: **idéntico**, píxel a píxel.
  - 75 % + Recortar: 234×157 en los dos, con un 0,7 % de píxeles distintos.

### De dónde sale ese 0,7 %

Se comparó cada archivo intermedio. Los maestros, las luces calibradas y cinco de las seis tomas
alineadas son idénticos bit a bit. En la sexta hay **una fila del borde** que en un motor existe y en
el otro es negra: el recorte pone el límite justo en el borde de esa toma y el redondeo decide. Esa
fila cambia un poco la normalización de la toma, y eso mueve algún rechazo dentro de la imagen
(8 píxeles más allá de 10⁻³). Con las tomas alineadas del navegador, siril-cli da exactamente el
resultado del navegador, así que no hay otra causa. La prueba admite solo eso.

En la integración continua de la web no hay siril-cli: allí se comprueban los tamaños, cuántas se
apilan y que termina.

## Pendiente

- ~~Avisar si alguna toma se queda fuera y cuál~~: hecho en [E18b](e18b-fotos-fuera.md).
- Trazas con fotos reales: sin huecos entre tomas depende de la cámara del móvil (E16).
