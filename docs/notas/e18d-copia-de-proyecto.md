# E18d · Copia de un proyecto, y darks a la vista

Los proyectos viven en el disco privado del navegador (OPFS). Si se borran los datos del sitio, se
van, y no había forma de sacarlos enteros. El usuario pidió poder guardar una copia.

## Qué hace

- **Guardar copia**, en el proyecto: baja un `.zip` con las fotos, el resultado, las ediciones y la
  astrometría.
- **Abrir una copia**, en Proyectos: enseña qué lleva (fotos, tamaño y fecha) y crea un proyecto
  nuevo. Si el nombre ya está, le pone «(copia)» y no toca el otro.
- Se puede cancelar en cualquier momento, sin dejar nada a medias.

## Cómo

- `web/app/copia.js`, sin DOM: escribe y lee el ZIP. Va sin comprimir, porque las fotos casi no encogen, y con ZIP64 si pasa
  de 4 GB. No usa bibliotecas.
- No carga las fotos en memoria: el `Blob` de la copia se compone de los archivos del OPFS, sin
  duplicarlos, y antes se recorren de 4 en 4 MB para el CRC-32 (unos 650 MB/s en Node).
- No van `process/`, `masters/`, lo exportado ni las previas de Editar: la app los vuelve a hacer.
- Al abrir se comprueba el CRC de cada archivo. Solo entran rutas dentro del proyecto y, en las
  carpetas de tomas, solo fotos. Vale también un ZIP rehecho en un ordenador (comprimido o dentro de una carpeta).
- La ficha se escribe al final; si algo falla, se borra lo copiado.
- `astrometria.json` guarda la fecha de `resultado.fit` para saber si quedó anticuada, y esa fecha
  cambia al restaurar: la copia la quita si estaba al día y al abrir se pone la nueva.
- Guardar ocupa el motor, para que un procesado no cambie los archivos mientras se leen.

## Comprobado

- `web/pruebas/copia.prueba.js` (Node y Chromium): ida y vuelta, ZIP64 (con el límite bajado), copias cortadas, dañadas o
  de una versión más nueva, rutas peligrosas y cancelar.
- `tools/test-copia.sh`: Python abre los dos tipos de ZIP y la app abre el que rehace Python.
- `tools/test-beta-web.sh`, con el motor real: guardar el proyecto de DNG (127 MB, 1 s), borrarlo, recargar,
  abrir la copia y exportar. Sale el mismo PNG, byte a byte; y se puede volver a procesar.

Sin probar: una copia real de varios GB, y la descarga en el Galaxy 👤.

## Darks, flats y bias no se encontraban

El usuario actualizó y no vio dónde añadirlos (E18c). Tres causas: la app se abría en **Apilar**, que es la prueba
rápida y no calibra; los botones estaban en un desplegable cerrado, debajo de las fotos; y los
nombres en español no se reconocían. Ahora:

- La app se abre en **Proyectos**.
- Apilar dice que es una prueba rápida y lleva a Proyectos.
- En el proyecto, «Añadir darks, flats o bias» está arriba, y los tres botones, siempre a la vista
  y con el nombre en inglés.

La primera subida no se publicó: `test-pagina-web` con `SITIO=1` entra por la raíz del sitio, que redirige a
`app/` y pierde el `#/apilar`. Solo se había corrido sin `SITIO=1`. Ahora la prueba comprueba que se abre Proyectos y pasa a
Apilar por el menú.
