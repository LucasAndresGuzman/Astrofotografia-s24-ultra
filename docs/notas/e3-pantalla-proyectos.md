# E3 · Pantalla de proyectos

Plan: «Lista, crear, renombrar y borrar». Hecho cuando: «Captura y prueba de interfaz pasan».

## Qué hay

Vista nueva `#/proyectos` (`web/app/vista-proyectos.js`). Es la primera pestaña de la barra:
Proyectos, Apilar, Ajustes. Usa el repositorio de E2 directamente, no el motor, así que se ve
mientras el motor wasm carga.

- **Lista:** del más reciente al más antiguo. Cada proyecto muestra su nombre, las tomas por
  tipo (solo los tipos que tienen: «20 luz · 10 oscuras · 15 planas · 30 bias», o «Sin tomas
  todavía») y la fecha de modificación. Cada uno tiene botones de renombrar y borrar de 44 px,
  con etiqueta accesible «Renombrar «nombre»».
- **Vacía:** explica qué es un proyecto.
- **Dañado:** si la ficha no se puede leer, el proyecto sale marcado y solo se puede borrar.
- **Sin OPFS** (navegación privada en algunos navegadores): los proyectos van en memoria y la
  vista avisa de que se perderán al cerrar.
- **Crear y renombrar:** un `<dialog>` con un campo.
  - Los errores de E2 (vacío, más de 80 caracteres, repetido) salen debajo del campo y el
    diálogo sigue abierto.
  - El error se quita al escribir.
  - Intro guarda.
  - El campo no lleva `required`: la burbuja nativa de validación es gris y rompería el modo
    rojo, así que el aviso de nombre vacío es el nuestro.
- **Borrar:** pide confirmación con lo que se pierde («Se borrarán sus 75 tomas (7,5 MB) de
  este navegador. No se puede deshacer.»). El foco empieza en Cancelar y Borrar va en el
  color de error.
- **Persistencia:** al crear el primer proyecto se pide `navigator.storage.persist()` (E2),
  para que el navegador no borre los datos si le falta espacio.

Por ahora pulsar un proyecto no hace nada: abrirlo y ver sus tomas es de E5. Hasta entonces,
la vista que se abre por defecto sigue siendo Apilar.

## Fallo encontrado en la prueba

En los diálogos, Intro no creaba nada. Un formulario se envía con su **primer** botón de
envío, y ese era Cancelar. Cancelar es ahora `type="button"` y cierra el diálogo
(`data-cerrar`). La prueba lo cubre: crea con Intro.

## Prueba y capturas (`tools/capturas-web.sh`)

- **El flujo** se añade al de E1 y corre en móvil y escritorio, con los dos temas, sobre el
  OPFS real de cada contexto, con la fecha fija (`clock.setFixedTime`):
  1. vacío → texto explicativo;
  2. 3 proyectos de ejemplo con fechas fijas y uno dañado → orden, recuentos y el dañado sin
     renombrar;
  3. crear con nombre repetido en minúsculas → aviso con el nombre existente y el diálogo
     abierto; el aviso se quita al escribir; Intro crea y el nuevo sale el primero;
  4. nombre vacío → aviso propio; Cancelar y Escape no crean nada;
  5. renombrar: trae el nombre, el botón dice Guardar, conserva las tomas y sube a la cabeza;
  6. borrar: el texto dice «75 tomas (7,5 MB)», el foco está en Cancelar y Cancelar no borra;
     borrar el normal y el dañado → sus carpetas desaparecen del OPFS;
  7. recargar → los proyectos siguen ahí.
- **Capturas:** 4 estados nuevos (vacío, lista, error al crear, confirmar borrado) × 4
  combinaciones de vista y tema = 16. En total hay 40 referencias, todas iguales en una
  segunda pasada, y 173 comprobaciones OK.
- **Modo rojo:** las 8 capturas nuevas en rojo, con los diálogos abiertos, no tienen ningún
  píxel verde ni azul.

## Comprobaciones

- `tools/capturas-web.sh`: Capturas OK (40/40 iguales a la referencia).
- `tools/test-proyectos.sh`: Proyectos OK (12 × 2).
- Con el motor wasm real: `tools/test-pagina-web.sh` W10 OK y
  `SITIO=1 tools/test-pagina-web.sh` W12 OK.
