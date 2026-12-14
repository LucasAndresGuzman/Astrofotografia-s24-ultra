# E2 · Modelo de proyecto

Plan: «Proyectos con carpetas lights, darks, flats y bias en almacenamiento interno (en la
web, OPFS)». Hecho cuando: «Pruebas unitarias del repositorio de datos».

## Almacén (`web/app/almacen.js`)

Un almacén es un árbol de archivos con rutas relativas. Tiene `escribir`, `leer`,
`leerTexto`, `listar`, `existe`, `crearCarpeta` y `borrar`. Hay dos implementaciones:

- **`AlmacenOpfs`**: el disco privado del navegador, usado desde la página con la API
  asíncrona de OPFS.
  - Es el mismo OPFS que el motor wasm monta en `/opfs`. Comprobado: Siril hace `cd` a
    `/opfs/proyectos/<id>/lights`, convierte las tomas que guardó la página y la página ve
    después los archivos de `process/` que escribió Siril.
  - `escribir` usa `createWritable`, que solo cambia el archivo al cerrar: un fallo a medias
    deja el anterior intacto.
  - `persistir()` pide `navigator.storage.persist()`, para que el navegador no borre los
    proyectos si le falta espacio. Lo usará E3 al crear el primer proyecto.
- **`AlmacenMemoria`**: para las pruebas en Node y como reserva sin OPFS.

En la app (después de D) habrá un tercero sobre el almacenamiento interno de Android, con la
misma interfaz.

Las rutas con `..` se rechazan, así que una ruta no puede salir del almacén.

## Repositorio (`web/app/proyectos.js`)

```
proyectos/<id>/proyecto.json   {formato: 1, id, nombre, creado, modificado}
proyectos/<id>/lights/  darks/  flats/  biases/
```

- **Carpetas:** se llaman como en los scripts estándar de Siril (`biases`, no `bias`), así el
  generador de E6 puede seguirlos. Los nombres en pantalla van en `TIPOS`: Luz, Oscuras,
  Planas y Bias.
- **Qué es la verdad:** la lista de tomas sale de los archivos, no del JSON. El JSON solo
  guarda lo que no se puede deducir: nombre y fechas.
- **El id no cambia al renombrar:** las rutas que conoce el motor siguen valiendo.
- **Operaciones:** `listar` (del modificado más reciente al más antiguo, con recuento por
  tipo), `crear`, `obtener`, `renombrar`, `borrar`, `tomas`, `añadirTomas` (copia con
  progreso) y `quitarToma`.
- **Nombres de proyecto:** se normalizan los espacios; no pueden estar vacíos, pasar de 80
  caracteres ni repetirse (sin distinguir mayúsculas).
- **Nombres de archivo:** `nombreSeguro`, que ahora comparte con la página de apilado, quita
  tildes y símbolos y no pisa nombres existentes (`2_x`, `3_x`…). Antes la página encadenaba
  `3_2_x`.
- **Archivos que no son imágenes** que Siril lea se rechazan y se devuelven aparte.
- **Ficha dañada:** el proyecto sale en la lista marcado `dañado`, para poder borrarlo desde
  la interfaz.
- **Borrar:** solo acepta ids simples. No toca las carpetas `sesion-…` del motor, y el motor,
  al limpiar sesiones, solo borra `sesion-…`.
- **Errores:** `ErrorProyecto` con un `codigo`, para que la interfaz (E3) dé un mensaje claro.

## Pruebas (`tools/test-proyectos.sh`)

- 12 casos en `web/pruebas/proyectos.prueba.js`. Corren en Node con `AlmacenMemoria` y en
  Chromium con `AlmacenOpfs`, el OPFS real, cada caso en una carpeta vacía propia.
- Para que el resultado sea previsible, el reloj avanza un minuto por consulta y los ids son
  fijos.
- Qué cubren:
  - crear (ficha y carpetas) y nombres no válidos o repetidos;
  - el orden de la lista y que añadir tomas sube el proyecto;
  - renombrar (mismo id, mismas tomas);
  - borrar sin tocar nada más, incluido un intento con `../`;
  - añadir tomas: filtro, nombres limpios, orden natural, sin pisar, progreso y contenido;
  - quitar una toma (rechaza `../proyecto.json`) y tipos o proyectos inexistentes;
  - ficha dañada y archivos sueltos;
  - reabrir el repositorio, como al recargar;
  - `nombreSeguro`.
- Contraprueba: con el orden de la lista invertido y `nombreSeguro` sin pasar a minúsculas
  fallan 3 casos en cada almacén.
- Añadido a CI (`web.yml`).

## Comprobaciones

- `tools/test-proyectos.sh`: Proyectos OK (12 casos × 2 almacenes).
- Motor real sobre un proyecto en OPFS: `convert` de 3 tomas → `process/` visible desde la
  página.
- La página de apilado usa ya `nombreSeguro` y `EXTENSIONES` de `proyectos.js`:
  `tools/test-pagina-web.sh` W10 OK y `tools/capturas-web.sh` Capturas OK (24/24 iguales).

## Para los bloques siguientes

- **E3:** pantalla de proyectos sobre este repositorio y `persistir()` al crear el primero.
- **Dónde van los intermedios (E6/E8):** en la prueba anterior, `convert` dejó `process/`
  dentro del proyecto. Falta decidir si se quedan ahí o en la carpeta de sesión del motor;
  apunta a la sesión, que se limpia sola.
- **Dos pestañas sobre el mismo proyecto:** no se protege. Si hiciera falta, se haría con
  Web Locks, como las sesiones del motor.
