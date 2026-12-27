# E18b · Qué fotos se quedaron fuera

Pendiente de E8 y E18a: Siril puede dejar fotos fuera sin que se note. El resultado decía «19 de 20
luces alineadas», pero no cuál faltaba.

## Qué hace

En el resultado de Procesar, si faltó alguna, sale un desplegable: «6 fotos se quedaron fuera». Da
los nombres originales en dos grupos:

- **Siril no pudo alinearlas**: pocas estrellas, nubes o mucho movimiento.
- **Descartadas por calidad**, de peor a mejor, si se eligió usar solo las mejores.

Si entraron todas, no aparece nada.

## De dónde sale

De dos archivos que Siril deja en `process/`, leídos antes de borrarla (`web/app/fuera.js`):

- `light_conversion.txt`: qué foto es cada `light_00003.fit`.
- La secuencia que se alineó (`light_.seq`, `pp_light_.seq` o `res_…`): las que no pudo alinear
  quedan como no incluidas (`I 3 0`), y las demás llevan su wFWHM, el tamaño de las estrellas
  corregido por cuántas se reconocen.

De las alineadas se apilaron N («Integration of N images»); las que sobran son las de mayor wFWHM,
que es como elige `-filter-wfwhm`. Si no se pueden leer los archivos, no se dice nada: el procesado
no falla por esto.

## Comprobado

- Con siril-cli, 8 tomas de las que una no tiene estrellas y otra está movida (4 px): en una y en dos
  pasadas la lista coincide con las tomas que Siril leyó al apilar. También en color (las medidas van
  en la capa verde) y a mitad de tamaño.
- `tools/test-procesado-web.sh`, con el motor real: se importan las dos fotos malas. Con todas, queda
  fuera la de nubes; con el 90 %, también la movida.
- `web/pruebas/fuera.prueba.js`: 6 casos. Captura nueva `procesar-fuera`.

## A tener en cuenta

La foto movida, si se usan todas, **sí entra en el apilado**: Siril la alinea igual. Su wFWHM es 5,3
frente a 3,1 de las demás. Reducida a la mitad, con menos de 20 estrellas por toma, la medida se
vuelve poco fiable y el 75 % descartó otras dos antes que esa.

## Pendiente

- Avisar de las que entraron siendo mucho peores que el resto. Hace falta ver fotos reales para
  elegir el límite (E16).
