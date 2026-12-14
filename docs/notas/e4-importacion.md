# E4 · Importación de fotos

Plan: «Selector múltiple (en la web, el del navegador; SAF tras D), copia con progreso,
clasificación por tipo». Hecho cuando: «Importa 50 archivos en la prueba».

## Vista de proyecto (`#/proyecto/<id>`, `web/app/vista-proyecto.js`)

- Se abre tocando un proyecto de la lista: toda la tarjeta es el enlace y los botones de
  renombrar y borrar quedan por encima.
- La pestaña Proyectos sigue marcada: `vistas.js` tiene `PADRE` y `parametroVista()`.
- Arriba, el nombre y las tomas por tipo (luz, oscuras, planas, bias). E5 añadirá
  miniaturas y la gestión de tomas.
- Un id que no existe muestra «Proyecto no encontrado» y oculta la importación.

## Importar en tres pasos

1. **Elegir o soltar.** El selector del navegador (en el móvil, el de Android) o arrastrar
   fotos y **carpetas enteras** en escritorio.
   - `archivosSoltados` recorre las carpetas con `webkitGetAsEntry` y lee `readEntries` por
     lotes. Cada archivo guarda su `rutaRelativa`.
   - Cada tanda **se suma** a la revisión. Así se juntan las luces de una carpeta y las
     oscuras de otra; la misma foto dos veces entra una sola.
2. **Revisar.**
   - Un resumen: «50 fotos · 5 MB: 20 luz · 10 oscuras · 15 planas · 5 bias».
   - Los archivos que no son fotos se nombran y se ignoran.
   - Avisa si no cabe en el espacio que dice `navigator.storage.estimate()`.
   - Cada foto muestra el tipo propuesto y **por qué** («cabecera FITS: IMAGETYP = Flat
     Field», «por el nombre», «por la carpeta «Darks»», «sin pistas: luz por defecto»).
   - El tipo se cambia con cuatro botones. No es un `<select>`: el selector nativo de
     Android es una ventana del sistema que no sigue el modo rojo.
3. **Copiar.**
   - Barra y «Copiando a «Pléyades»: 22 de 50 · dark_002.cr2», con **Cancelar**. Mientras
     copia no se pueden elegir más fotos.
   - Al terminar dice lo que pasó: «Importadas 27 fotos (7 oscuras · 15 planas · 5 bias). 23
     ya estaban y se saltaron.» o «Importación cancelada: se copiaron 23 de 50.».
   - Si falta espacio (`QuotaExceededError`), lo explica.

## Clasificador (`web/app/clasificar.js`)

Pistas, de más a menos fiable:

1. **Cabecera FITS** (`IMAGETYP`, `FRAME`, `FRAMETYP` u `OBSTYPE`). La escriben NINA, APT,
   SharpCap, KStars, ASIAIR… Se leen solo los primeros bloques del archivo.
2. **Nombre del archivo** y, si no dice nada, sus **carpetas**, de la más cercana a la más
   lejana. Las palabras valen en inglés y en español, sin distinguir tildes ni mayúsculas,
   y con números pegados (`Dark001`).
   - «offset» y «zero» cuentan solo si no hay otra palabra: NINA pone `offset30` en el nombre
     de las tomas de luz.
3. **Por defecto, luz.**

Los **dark flats** van como bias: en los scripts de Siril el bias maestro solo calibra las
planas, que es lo que hace un dark flat.

Los RAW/DNG no traen el tipo en ninguna parte salvo el nombre. La exposición de su EXIF
podría delatar los bias; queda para más adelante.

## Repositorio (E2) ampliado

`añadirTomas(id, tipo, archivos, {alProgreso, señal, omitirRepetidas})` (la forma de E2 sigue
valiendo):
- **Cancelar** con `AbortSignal`, entre una foto y la siguiente; lo copiado se queda.
- **Repetidas:** se salta una foto con el mismo nombre limpio y el mismo tamaño que otra que
  ya está, así importar dos veces la misma carpeta no duplica. Con otro tamaño entra como
  `2_…`.
- Devuelve `{añadidas, repetidas, rechazadas, cancelado}`.

## Pruebas

- **`tools/test-proyectos.sh`** (Node y Chromium con OPFS real):
  - 2 casos nuevos de proyectos: repetidas y cancelar a mitad;
  - 6 del clasificador: palabras, cabecera FITS (comillas dobladas, no-FITS), prioridad
    cabecera > nombre > carpeta > defecto, FITS roto, carpetas soltadas (entradas falsas con
    lotes) y una tanda con progreso.
  - Total: 14 × 2 + 6 × 2.
- **`tools/capturas-web.sh`**, el **«importa 50 archivos»** del plan, en las 4 combinaciones
  de vista y tema y sobre el OPFS real:
  - 50 fotos de 100 000 bytes:
    - 20 FITS con `IMAGETYP = Light Frame`;
    - 10 `dark_NNN.cr2`;
    - 15 FITS `IMG_1NN.fits` con `Flat Field`;
    - 4 `bias_NNN.dng`;
    - 1 `IMG_9999.dng` sin pistas;
  - más un `notas.txt`.
  - Se comprueba:
    - resumen y motivos; cambiar el DNG a bias a mano; elegir de nuevo las oscuras sin que
      se dupliquen;
    - **freno en la escritura nº 24**, que parchea `FileSystemWritableFileStream.close`:
      progreso «22 de 50», selector desactivado, Cancelar → «se copiaron 23 de 50» y
      recuento 20/3/0/0;
    - recargar e importar las 50 otra vez → 27 nuevas y 23 saltadas, recuento 20/10/15/5;
    - en el OPFS, cada foto en su carpeta y con sus 100 000 bytes;
    - la lista de proyectos con el recuento nuevo y el proyecto inexistente.
  - 4 capturas nuevas por combinación: proyecto vacío, revisión, importando e importado.
    En total 56 referencias, iguales en una segunda pasada, y 275 comprobaciones.
  - Ninguna captura en modo rojo tiene píxeles verdes ni azules.
- Con el motor wasm real: `tools/test-pagina-web.sh` (W10) y `SITIO=1` (W12).

## Para los bloques siguientes

- **E5:** miniaturas (con vista previa de los DNG), quitar tomas y cambiar el tipo de las ya
  importadas.
- **Tras D:** el selector del sistema (SAF) en la app, con la misma revisión.
