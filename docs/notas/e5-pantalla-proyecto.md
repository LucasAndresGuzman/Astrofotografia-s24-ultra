# E5 · Pantalla del proyecto: miniaturas y gestión de tomas

Plan: «Recuento por tipo y miniaturas (incluida la vista previa de los DNG)». Hecho cuando:
«Captura de pantalla correcta». También se resuelve lo que quedó anotado en E4: quitar tomas
y cambiar el tipo de las ya importadas.

## Qué se ve

- Arriba sigue el recuento por tipo de E4.
- Debajo, la sección **Tomas**: un grupo plegable por tipo con cuántas son y cuánto ocupan
  («Luz 9 · 255,8 kB»), y una cuadrícula de miniaturas 3:2. Cada miniatura lleva el formato
  (FITS, DNG, JPG…) y debajo el nombre del archivo.
- Una toma sin vista previa posible (CR3, ORF, un archivo dañado) muestra solo su formato en
  el centro, sin romper la cuadrícula.
- Tocar una miniatura la **elige** (borde de acento y ✓). «Elegir todas» por grupo; pulsado
  otra vez, «Ninguna».
- Con alguna elegida aparece una **barra fija** sobre la navegación (en escritorio, abajo y
  centrada): cuántas, «Ninguna», **Pasar a** luz/oscura/plana/bias (el tipo en que ya están
  todas sale desactivado) y **Quitar del proyecto**.
- Quitar pide confirmación con lo que ocupa y aclara que los originales no se tocan. Escape
  o salir de la vista vacía la selección.
- El resultado («Pasadas 2 tomas a planas.», «Quitadas 2 tomas del proyecto.») sale en la
  propia sección Tomas.
- El visor a pantalla completa es E9; aquí solo hay miniaturas.

## Miniaturas (`web/app/miniaturas.js`)

Se calculan en la página, sin el motor: leer una vista previa no justifica arrancar Siril, y
así funcionan también con el motor ocupado apilando.

- **FITS** (8, 16, 32 bits, enteros o coma flotante, con BZERO/BSCALE; 1 o 3 canales):
  - se leen solo las filas necesarias para ~192 px de lado (`slice` del archivo; una toma de
    50 MB lee unos cientos de kB);
  - las cámaras con matriz de Bayer se ven grises con la media de 2×2;
  - estirado enlazado como el automático de Siril: mediana y MAD, negro en
    `max(mín, mediana − 2,8·MAD)` y curva de medios tonos que lleva el fondo a 0,25;
  - FITS guarda la fila 0 abajo: se da la vuelta salvo `ROWORDER = 'TOP-DOWN'`.
- **RAW con TIFF** (DNG, CR2, NEF, ARW, PEF, y la cabecera de RW2 y RAF):
  - se recorren IFD0, la cadena y los SubIFD buscando vistas previas: JPEG (0x201/0x202 o
    tiras con compresión 6/7 que no sean el RAW: CFA 32803 o LinearRaw 34892) o RGB de 8 bits
    sin comprimir;
  - se elige el JPEG más pequeño de al menos 4 000 bytes (los diminutos suelen ser 160×120
    de relleno) y, si no hay, el RGB más pequeño de al menos 128 px de ancho;
  - se respeta la orientación EXIF (3, 6, 8): el DNG del Galaxy en vertical sale en
    vertical;
  - RW2: JPEG en la etiqueta 0x2E. RAF: desplazamiento y tamaño en la cabecera (84/88).
  - CR3 (ISO BMFF) y ORF quedan sin vista previa por ahora.
- **JPEG, PNG, TIFF normal**: `createImageBitmap` del propio navegador.
- `dibujar()` recorta para llenar el lienzo (como `object-fit: cover`) y gira según la
  orientación.

## Rendimiento y memoria

- Solo se calculan las miniaturas **que se ven** (IntersectionObserver con 200 px de
  margen) y **de una en una**, para que un proyecto de 300 tomas no lea 300 archivos a la
  vez.
- Cada resultado se guarda **ya reducido** a 192×128 en memoria mientras la página está
  abierta. Volver al proyecto, pasar tomas de tipo o quitar no recalcula nada.
- La clave lleva proyecto, tipo, nombre y tamaño, así que una toma cambiada se recalcula.
- `abrir()` lee la ficha y las listas de los cuatro tipos y después pinta recuento y
  cuadrícula a la vez: nunca se ve el recuento nuevo con la cuadrícula vieja. Si se abre dos
  veces seguidas, solo pinta la llamada más reciente, y las miniaturas de una cuadrícula ya
  sustituida se descartan.
- `almacen.archivo(ruta)` devuelve un `File` sin leerlo entero (en OPFS, `getFile()`), y
  `Proyectos.archivoToma()` lo envuelve validando tipo y nombre.

## Gestión de tomas (`web/app/proyectos.js`, `web/app/almacen.js`)

- `quitarTomas(id, tipo, nombres)` sustituye a `quitarToma`: valida todos los nombres antes
  de borrar y toca la fecha de modificación una sola vez.
- `moverTomas(id, de, a, nombres)` pasa tomas a otro tipo:
  - si en el destino ya hay una con ese nombre, la movida se renombra igual que al importar
    (`nombreSeguro`, «x (2).fits»);
  - devuelve `[{nombre, nuevo}]`.
- `almacen.mover(origen, destino)`:
  - en OPFS usa `FileSystemHandle.move()` (sin copiar los bytes) con copia y borrado de
    respaldo;
  - en memoria, copia y borra;
  - falla si el destino existe.

## Comprobación

- **Pruebas unitarias** (`tools/test-proyectos.sh`, en Node y en Chromium con OPFS):
  - 15 casos de proyectos (nuevo: quitar y mover varias tomas);
  - 6 del clasificador;
  - 9 de miniaturas con archivos sintéticos (`web/pruebas/ficheros-prueba.js`): FITS de 16
    bits volteado y con ROWORDER, color en coma flotante, Bayer 2×2, DNG con JPEG en SubIFD
    y orientación, DNG big-endian, miniatura RGB, CR2 con varios JPEG, RAF, RW2, CR3, ceros
    y desplazamientos fuera del archivo.
- **Capturas** (`tools/capturas-web.sh`, flujo `flujoMiniaturas`):
  - la página fabrica fotos de verdad: FITS con estrellas (monocromo de 16 bits y color en
    coma flotante), un JPEG del navegador, un DNG con vista previa JPEG en SubIFD, otro con
    miniatura RGB y orientación 6, y un CR3 sin vista previa;
  - comprueba que todas salvo el CR3 se dibujan y no están negras (brillo medio y máximo
    de cada lienzo);
  - elige dos «oscuras» que son planas y las pasa a planas;
  - prueba «Elegir todas» y «Ninguna»;
  - quita dos con el diálogo (primero cancelando);
  - comprueba cómo queda en el OPFS.
  - Capturas nuevas: `proyecto-tomas`, `proyecto-seleccion` y `quitar-tomas` en móvil y
    escritorio, tema oscuro y rojo. En rojo, sin un píxel verde ni azul, miniaturas
    incluidas (las pasa el filtro SVG).
- `capturar()` espera a que no quede ninguna miniatura a la vista sin dibujar, para que las
  capturas salgan siempre iguales.

## Pendiente

- Vista previa de CR3 (caja `PRVW` en ISO BMFF) y ORF, si el usuario las usa.
- La prueba con DNG reales del Galaxy (Expert RAW y la cámara normal) queda para cuando el
  usuario las pruebe en la web publicada.
