# E13 · Ajustes de procesado

Plan: «Hilos, RAM máxima, resolución, 16/32 bits, borrar intermedios».
Hecho cuando: «Los valores llegan a Siril (setmem, setcpu)».

## Qué hace

Tarjeta **Procesado** en la vista de ajustes (`web/app/vista-ajustes.js`):

| Ajuste | Valores (por defecto) | Llega a Siril como |
|---|---|---|
| Hilos | 1 … los del motor (todos) | `setcpu N` |
| Memoria para apilar | 10 … 90 % de la memoria libre, de 5 en 5 (90 %, el de Siril) | `setmem 0.9` |
| Resolución | completa, mitad, un cuarto (completa) | `seqresample <luces> -scale=0.5 -interp=area -prefix=res_` |
| Profundidad | 32 o 16 bits (32) | `set32bits` / `set16bits`, y `-32b` en `stack` solo con 32 |
| Borrar los intermedios | sí / no (sí) | (lo hace la página: borra `process/` al terminar bien) |

- `web/app/ajustes.js` (sin DOM) los valida (lo guardado puede ser viejo o estar roto), los
  guarda en `localStorage` (son del navegador, no de un proyecto) y los convierte en opciones
  de `generarScript` (`opcionesScript`).
- `setcpu`, `setmem` y `set16bits`/`set32bits` van **siempre** en el paso «Preparar», con el
  valor elegido o el de por defecto: el motor sigue vivo entre procesados y recuerda lo que se
  le dijo la vez anterior. Sin esto, volver a «todos los hilos» no los devolvería.
- Los hilos máximos son los que tiene el motor al arrancar (`motor.hilosMaximos`, de
  `memoria().hilos` antes de cualquier `setcpu`). Si un ajuste guardado pide más (otro
  dispositivo), se recorta.
- La tarjeta **Motor** de Ajustes enseña los hilos en uso: «2 de 4» después de un procesado
  con 2.
- La pantalla de procesado resume los ajustes debajo de la cámara, con un enlace «cambiar».
  Al volver de Ajustes, el plan se rehace.

### Resolución de procesado

`web/app/script-siril.js` tiene dos opciones nuevas: `escala` (1, 0,5 o 0,25) y `modoBits`
(null, 16 o 32). Con escala < 1 hay un paso nuevo, «Reducir a la mitad de resolución», entre
calibrar y alinear:

- **Después de revelar** el mosaico Bayer (`calibrate … -cfa -debayer` o `convert -debayer`):
  reducir los píxeles del sensor sin revelar mezclaría los colores.
- **Antes de alinear**, que es lo más lento; el apilado también trabaja con 4 (o 16) veces
  menos píxeles.
- Interpolación `area` (la de Siril por defecto para reducir: promedia, no pierde señal).
- Los maestros se hacen a resolución completa: se calibra a tamaño completo y luego se reduce.

Limitación: en fotos pequeñas pueden quedar pocas estrellas para alinear. Con el juego
sintético de 240×160 reducido a 120×80, `register` no encontró parejas de estrellas; por eso la
prueba usa 480×320 (240×160 reducido) y la nota de la tarjeta lo avisa. Es para fotos de 50 o
200 MP del móvil.

### 16 bits

`set16bits` cambia la preferencia `force_16bit` de Siril: los intermedios (conversión,
calibración, alineado) se guardan como enteros de 16 bits y el apilado sin `-32b` sale en 16
bits. Ocupa la mitad de disco y de memoria. La edición y la exportación sobre un resultado de
16 bits funcionan (comprobado con siril-cli: estirado, `save`, `savejpg`, `savetif`).

### Memoria: el tope de 1900 MB

El Siril de 32 bits (wasm32 lo es) no deja pasar de 1900 MB a una operación
(`get_max_memory_in_MB`). La memoria libre del motor web son los ~4 GB del montón de wasm
menos lo usado (parche 0008), así que **por encima del 50 %** el límite es siempre 1900 MB y
mover el deslizador no cambia nada. Bajarlo sí sirve: con 25 %, Siril apila con ~1000 MB y
procesa por bloques más pequeños. En el móvil el montón puede ser menor (E14 lo estudiará).

## Comprobación («Hecho cuando»)

`tools/test-ajustes-web.sh` (motor wasm real en Chromium, proyecto sintético en color de
480×320 con 6 luces, 3 oscuras, 3 planas y 3 bias):

1. En Ajustes elige 2 hilos (de 4), 25 % de memoria, mitad, 16 bits y conservar los
   intermedios; siguen igual al recargar la página.
2. La pantalla de procesado los resume; el script lleva `setcpu 2`, `setmem 0.25`,
   `set16bits`, `seqresample pp_light -scale=0.5 …` y ningún `-32b`.
3. Procesa, y **Siril dice** que los recibió:
   - «Using now 2 logical processors» (setcpu)
   - «Usable memory for stacking changed to 0.25» (setmem)
   - «16-bit per channel in processed images mode is active» (set16bits)
   - luces `res_pp_light_*` de 240×160 a 16 bits
   - «Using 1008 MB memory maximum for stacking»
4. Después, el motor tiene puestos 2 hilos (`memoria()`), `get core.mem_ratio` = 0.25 y
   `get core.force_16bit` = true. El resultado es 240×160, el FITS descargado tiene
   BITPIX 16 y viñeteo corregido, y `process/` sigue en OPFS (48 archivos). La tarjeta Motor
   dice «2 de 4».
5. **Contraprueba**: «Valores por defecto» y procesar otra vez: `setcpu 4`, `setmem 0.9`,
   `set32bits`, sin `seqresample` y con `-32b`; Siril vuelve a 4 hilos, 0.9 y 32 bits, apila
   con 1900 MB, el resultado es 480×320 a BITPIX −32 y `process/` se borra.

```
E13 OK (los ajustes llegan a Siril: setcpu, setmem, set16bits/set32bits, seqresample)
```

Además:

- `tools/test-scripts-siril.sh`: caso nuevo `color-mitad-16bits` con siril-cli (480×320 →
  240×160, BITPIX 16, gradiente 0); `medir` da ahora también `bitpix` y los demás casos
  comprueban que salen a −32. `tomas-calibracion.py generar` acepta `--tamano AxH` (las
  estrellas crecen con el área; con el tamaño de siempre, los datos son los mismos).
- Pruebas unitarias: `web/pruebas/ajustes.prueba.js` (6 casos: lo guardado roto, memoria en
  pasos, guardar y leer, hilos recortados, opciones del script, resumen) y un caso nuevo en
  `script-siril.prueba.js` (reducir y 16 bits, con y sin calibración; escala y bits no
  válidos). En Node y en Chromium.
- Capturas: 128 (8 nuevas: `ajustes-procesado` y `procesar-ajustes` en las 4 combinaciones;
  cambian las de ajustes y procesar). El flujo comprueba los valores por defecto, elegirlos,
  `localStorage`, el plan con el paso de reducir, los comandos que recibe el motor simulado y
  volver a los de por defecto.
- Siguen bien: procesado E8/E9, edición E10/E11, exportar E12, W10.

## Fallo encontrado

`alAbrir` (vistas.js) guarda **una** función por vista: registrar la tarjeta de procesado
reemplazaba a la que pinta los datos del motor, y la tarjeta Motor se quedaba con lo de la
primera visita. Ahora `iniciarAjustes()` devuelve su función y app.js registra las dos juntas.
Lo encontró la prueba con el motor real («el motor usa 4 hilos» cuando eran 2).

## 👤 Para probar en el Galaxy

- Procesar fotos de 50 MP a la mitad y comparar el tiempo con resolución completa.
- Con 16 bits, ver si el procesado de muchas tomas deja de cerrar el navegador.
- Bajar hilos y notar si el móvil se calienta menos.
