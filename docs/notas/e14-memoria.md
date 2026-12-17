# E14 · Memoria

Plan: «Leer la RAM disponible del sistema y adaptar el procesado por bloques».
Hecho cuando: «Apila 60 tomas de 12 MP en la prueba sin superar el límite».

## El problema

En el motor web, Siril creía tener **toda la memoria de WebAssembly**. El parche 0008 hacía
que `get_available_memory()` devolviera lo que el montón aún podía crecer hasta
`MAXIMUM_MEMORY` (4 GB). Con eso:

- el apilado calculaba sus bloques para ~1900 MB (el tope de Siril de 32 bits);
- la alineación y la normalización elegían hilos para esa memoria;
- el montón crecía hasta ~2 GB.

En un móvil, el navegador cierra la pestaña mucho antes. Además, el disco se medía mal: el
`statvfs` de Emscripten es inventado (siempre ~1,9 GiB libres). Con 60 tomas de 12 MP la
alineación abortaba con «Not enough free disk space … 1.9 GiB available for 2.7 GiB needed»,
aunque el disco del navegador tuviera de sobra.

## Qué hace

### Límite de memoria del motor

- **Parche 0013** (`native/patches/0013-memoria-y-disco-web.patch`, solo Emscripten):
  - variable `siril_web_limite_mb` (0: sin límite);
  - `get_available_memory()` devuelve **lo que el montón aún puede crecer hasta el límite,
    más el hueco libre del final del montón** (`mallinfo().keepcost`).
  - Todo lo que Siril ya reparte por memoria se adapta solo: bloques del apilado, hilos de
    la alineación y la normalización, trozos de la deconvolución, comprobación de memoria
    de los filtros.
- **Puente**:
  - `siril_puente_limitar_memoria(mb)` lo pone y lo anota en el registro.
  - `siril_puente_memoria()` devuelve también `limite`.
- **API** (`web/motor/siril.js`): `motor.limitarMemoria(mb)`.
- **Página**:
  - `ajustes.js` calcula el límite: **automático, la cuarta parte de la RAM** que dice
    `navigator.deviceMemory` (entre 256 y 3072 MB; 1024 si el navegador no la dice), o uno
    elegido de 1, 2 o 3 GB.
  - `app.js` se lo pasa al motor al arrancar y cada vez que cambian los ajustes.
- **Ajustes**:
  - La tarjeta Procesado tiene «Límite de memoria del motor» (Automático · 1 GB · 2 GB · 3
    GB) y dice cuál se usa ahora, p. ej. «2048 MB (automático: 8 GB de RAM)».
  - La tarjeta Motor añade la fila «Límite».
  - El deslizador «Memoria para apilar» (`setmem`) sigue: es la parte de esa memoria libre
    que usa el apilado.

Chrome redondea `deviceMemory` a una potencia de 2, y solo lo da en páginas seguras (https o
localhost). Antes no pasaba de 8; el Chromium de la nube (158) ya dice 16 en una máquina de
16 GB. En el Galaxy S24 Ultra (12 GB) dirá 8 o 16, así que el límite automático será 2048 o
3072 MB: la tarjeta Motor lo dirá.

Las pruebas unitarias pasan `null` para «el navegador no lo dice». Pasar `undefined` usaba el
valor por defecto, que es la RAM del navegador: en Node no hay y en Chromium sí. Lo encontró
la segunda pasada de `test-proyectos.sh`, en Chromium.

### Por qué no cuentan los huecos de dentro

La primera versión devolvía `límite − memoria en uso`. Con el límite de 1024 MB, el montón
llegó a 1029, 1282 y 1393 MB en tres pasadas. Medido al empezar el apilado:

- montón de 706 MB, con 622 MB libres repartidos en 611 trozos;
- el hueco del final medía solo 137 MB.

Siril contaba los 622 MB como disponibles y pedía bloques de ~185 MB. Esos bloques no caben
en los trozos, así que el montón crecía. Contando solo lo que el montón puede crecer más el
hueco final, lo que Siril reserva según su cuenta **no puede hacer pasar el montón del
límite**. Si el montón queda troceado, Siril ve menos memoria y apila en bloques más pequeños:
va algo más lento, pero no se cae.

### Espacio libre del disco

- Parche 0013: `find_space()` devuelve `siril_web_disco_libre_mb` (−1: no se sabe y no frena).
- Puente: `siril_puente_espacio_libre(mb)`.
- API: `motor.espacioLibre(mb)`. Sin argumento, lo calcula con `navigator.storage.estimate()`
  (cuota − uso).
- La página lo actualiza antes de cada procesado (pantalla de procesado y «Apilar»), solo con
  el almacenamiento OPFS.

## Comprobación («Hecho cuando»)

`tools/test-memoria-web.sh` usa el motor wasm real en Chromium:

- `tools/tomas-grandes.py` genera 60 tomas mono de 4000×3000 a 16 bits (1,4 GB, en 21 s).
- El navegador dice tener 4 GB de RAM, así que el límite automático es 1024 MB.

1. Ajustes dice «1024 MB (automático: 4 GB de RAM)». El motor tiene el límite puesto: Siril
   cree disponibles 960 MB, con un montón de 64 MB.
2. Importa las 60 y procesa desde la interfaz, sin borrar los intermedios, midiendo
   `memoria()` cada segundo. Tarda 2,2 min: convertir 3 s, alinear 31–33 s, apilar
   1 min 34–37 s. El resultado es «4000×3000 px · 60 de 60 luces alineadas».
3. Siril apila con **~370 MB como máximo, en 31 bloques de 96 filas**. La alineación usa
   hasta 4 hilos.
4. **El montón de wasm no pasa de 1024 MB**: llegó a 700–919 MB según la pasada, con como
   mucho ~490–536 MB en uso.
5. **Contraprueba**: el mismo `stack` sin límite usa 1855 MB, en 7 bloques de 428 filas, y el
   montón crece hasta ~2000–2130 MB.
6. **Disco**:
   - Siril no se quejó de espacio con el disco del navegador de verdad. Con el `statvfs` de
     Emscripten, la alineación abortaba.
   - Contraprueba: con 500 MB libres, `seqresample` de la secuencia alineada se niega
     («500.0 MiB available for 686.7 MiB needed»). `convert` no mira el espacio antes de
     empezar; las operaciones sobre secuencias sí.
7. El FITS se descarga y no hay errores en la consola.

```
E14 OK (60 tomas de 12 MP apiladas sin pasar del límite de memoria)
```

Para comparar, siril-cli de Linux con las mismas 60 tomas tarda 45 s, con un pico de 1650 MB
(4 bloques de 750 filas, 6,7 GB de presupuesto).

Además:

- `web/pruebas/ajustes.prueba.js`: caso nuevo «límite de memoria del motor» (7 casos), con
  automático según la RAM, elegido, valores no válidos y textos.
- El motor simulado tiene `limitarMemoria()` y anota los límites recibidos.
- Capturas: 128. Cambian las 8 de ajustes. El flujo comprueba:
  - el límite automático con 8 GB (2048 MB, que llega al motor simulado);
  - elegir 1 GB (llega 1024 y la tarjeta Motor dice «1024 MB (elegido)»);
  - `localStorage`.
- Las capturas del visor con imagen (`visor-ajustado`, `visor-zoom`, `visor-editado`) tienen
  un margen del 0,3 % en lugar del 0,1 %. Chromium reduce la imagen, con miles de estrellas
  de 1 px, de forma algo distinta de una carga a otra; una pasada de cada varias salía un
  0,1 % distinta, también con dos capturas seguidas iguales.
- CI: paso nuevo después de E13. Primero libera disco (dotnet, Android SDK y GHC del runner),
  porque la prueba necesita unos 7 GB.

## 👤 Para probar en el Galaxy

- Ajustes → Motor: ¿qué límite dice? «2048 MB (automático: 8 GB de RAM)» o «3072 MB
  (automático: 16 GB de RAM)».
- Procesar muchas tomas grandes y ver si Chrome sigue vivo. Si se cierra, bajar a 1 GB.
- Comparar el tiempo de apilado con 1 GB y con 3 GB.
