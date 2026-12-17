# E12 · Exportar y compartir

Plan: «TIFF, PNG, JPG y FITS; menú compartir (Web Share) y, tras D, galería del sistema».
Hecho cuando: «Los cuatro formatos se abren correctamente».

## Qué hace

`#/exportar/<id>` (`web/app/vista-exportar.js`; botón «Exportar» en el proyecto, en el visor y
en la edición después de aplicar):

- **Imagen**: la editada (`editado.fit`, E10/E11) o la lineal (`resultado.fit`). Sin edición
  solo hay la lineal y lo dice, con un botón a «Editar».
- **Formato** y sus comandos de Siril (`web/app/exportar.js`, sin DOM):

  | Formato | Opciones | Comando |
  |---|---|---|
  | JPG | calidad 60…100 (95) | `savejpg exportar 95` (8 bits) |
  | PNG | — | `savepng exportar` (16 bits) |
  | TIFF | 8, 16 (por defecto) o 32 bits; comprimir sin pérdida (deflate, sí) | `savetif8`, `savetif`, `savetif32 exportar [-deflate]` |
  | FITS | — | `save exportar` (32 bits en coma flotante, con la cabecera) |

  - La lineal en JPG, PNG o TIFF se estira antes con el automático (`autostretch -linked`),
    como el visor; si no, saldría casi negra. En FITS va tal cual, para seguir procesando fuera.
  - **Tamaño**: original, 4096 o 2048 px de lado mayor (`resample -maxdim=`); los que no
    reducirían nada se desactivan.
- **Preparar archivo**: Siril lo escribe como `exportar.<ext>` en la carpeta del proyecto y la
  página lo lee de OPFS como `File`, sin copiarlo en memoria (un TIFF de 50 MP a 16 bits son
  300 MB). Al preparar otro formato, el anterior se borra.
  - Se borra **con el motor** (`motor.borrar`), no con el almacén: el sistema de archivos del
    motor recuerda lo que hay en OPFS y, borrado por fuera, Siril ya no podía volver a crear ese
    archivo («Siril cannot create JPG file»). Lo encontró la prueba con el motor real.
- **Descargar** y **Compartir** (Web Share: el menú de compartir de Android con WhatsApp,
  Drive, Google Fotos…). Son dos pasos porque el navegador solo abre el menú justo después de
  un toque, y preparar un archivo grande tarda. Si el navegador no comparte ese tipo de archivo
  (Chrome no comparte FITS) o no tiene menú de compartir (Chromium de escritorio en Linux), el
  botón se desactiva o se oculta y se explica que se descargue.
- Nombre: el del proyecto sin acentos ni caracteres raros, más «lineal» y el tamaño cuando
  toca: `Pleyades.jpg`, `Pleyades lineal 2048 px.tif`.
- Cambiar una opción deja de valer el archivo preparado (hay que volver a prepararlo).
- La **galería del sistema** queda para después de la etapa D (la app).
- En el visor, «Editar» y «Exportar» van al lado del nombre; el resumen de la edición queda
  en una línea con «…» (el detalle, en la edición y al pasar el ratón).

## Pruebas

- **Hecho cuando** (`tools/test-exportar-web.sh`, motor wasm real en Chromium):
  - Imagen lineal sintética de 2400×1600 (`resultado.fit`) y su versión estirada con siril-cli
    (`editado.fit`).
  - La página exporta 9 casos tocando los botones: JPG, PNG, TIFF de 16, 8 (sin comprimir) y 32
    bits, FITS, JPG reducido a 2048 px con calidad 90, y la imagen lineal en PNG (estirada) y en
    FITS. Comprueba comandos, nombre, medidas y descarga. **Chromium abre** los JPG y PNG
    (`createImageBitmap`).
  - `tools/exportar-verificar.py` abre cada archivo **fuera de Siril** con dos lectores:
    Pillow / tifffile / astropy (el lector FITS de la astronomía) e ImageMagick. Comprueba
    formato, tamaño, profundidad (8, 16, 32 bits) y los píxeles frente al FITS de origen:
    correlación ≥ 0,98 (≥ 0,95 en rangos para la lineal estirada), **no volteada** (en FITS la
    primera fila es la de abajo) y diferencia media dentro de la cuantización: JPG 0,0115
    (compresión), PNG y TIFF de 16 bits 4e-6, TIFF de 8 bits 0,001, TIFF de 32 bits y FITS 0.
  - Contrapruebas: un PNG volteado y un TIFF comparado con el origen equivocado fallan.
  - Solo queda en el proyecto el último archivo preparado.
- **Pruebas unitarias** (`web/pruebas/exportar.prueba.js`, Node y Chromium): 5 casos: los
  cuatro formatos y sus opciones, lineal con y sin estirar, tamaños (no amplía; redondeo como
  Siril), nombres y tamaños en bytes, y lo que Siril no aceptaría.
- **Capturas** (`tools/capturas-web.sh`): `exportar` y `exportar-listo` en las 4 combinaciones
  (120 capturas, 8 nuevas). El flujo simula el menú de compartir de Android (que, como Chrome, no
  comparte FITS) y comprueba que abrir no ejecuta nada, los comandos de TIFF 32, FITS lineal y
  PNG lineal, preparar y compartir el JPG, que cambiar el formato obliga a preparar de nuevo,
  el FITS sin compartir, la descarga y que solo queda el último archivo.
- CI: `test-exportar-web.sh` corre en cada push (con `imagemagick`, `python3-tifffile` y
  `python3-astropy` de Ubuntu).

## Pendiente

- Probar en el Galaxy (👤): compartir el JPG a WhatsApp o Google Fotos, descargar un TIFF y
  abrirlo en otra app, y el tiempo de preparar un TIFF de 50 MP.
- Tras D: guardar en la galería del sistema (MediaStore) desde la app.
