# Interfaz web (etapas W y E)

Una sola interfaz HTML para la web y la app Android (decisión del 2026-12-12). Desde el
2026-12-14 la etapa E se hace primero aquí, en la web.

- `app/` — la interfaz:
  - `motor.js` decide de dónde sale el motor: Siril en wasm en el navegador o, en la app
    (etapa D), el motor nativo con la misma API.
  - Vistas (E1): cada vista es un `<div class="vista" data-vista="…">` de `index.html` y se
    abre con `#/nombre`. `vistas.js` las muestra, marca la navegación y avisa al abrirlas
    con `alAbrir`. La navegación va en una barra inferior en el móvil y en la cabecera en
    escritorio. Vistas actuales: `proyectos` (E3, `vista-proyectos.js`), `proyecto/<id>` (E4 y E5,
    `vista-proyecto.js`: miniaturas, elegir, pasar de tipo o quitar tomas, e importación), `apilar` (W10) y `ajustes`.
  - Pantallas grandes (H1): desde 840 px de ancho de ventana (780 apaisada), paneles lado a lado
    (al final de `app.css`); por el ancho, no por el dispositivo, para seguir a la ventana de DeX.
    Plegables a medio abrir (H2): un panel en cada mitad, con los segmentos de ventana del navegador.
  - Tema (E1): oscuro o rojo nocturno, en `data-tema` de `<html>`. Lo maneja `tema.js` y se
    guarda en localStorage. En `app.css` todos los colores son variables y el modo rojo solo
    las cambia. Las imágenes pasan por un filtro SVG que deja solo el rojo.
  - Proyectos (E2): `proyectos.js` guarda los proyectos en `proyectos/<id>/`, con
    `proyecto.json` y las carpetas `lights`, `darks`, `flats` y `biases`. Lo hace sobre un
    almacén (`almacen.js`): OPFS en la web, memoria en las pruebas y, tras D, el almacenamiento
    de Android. El motor wasm ve esos archivos en `/opfs/proyectos/<id>/`.
  - Importación (E4): `clasificar.js` propone el tipo de cada foto (cabecera FITS, nombre o
    carpeta) y recorre las carpetas soltadas.
  - Miniaturas (E5): `miniaturas.js` las hace en la página, sin el motor: FITS estirado como
    el automático de Siril (leyendo solo las filas necesarias), vista previa JPEG o RGB de los
    RAW con estructura TIFF (DNG, CR2, NEF, ARW, PEF; también RW2 y RAF) con su orientación,
    y JPEG/PNG con el navegador.
  - Scripts de Siril (E6): `script-siril.js` arma la secuencia de comandos (maestros de bias,
    planas y oscuras, calibrar, alinear y apilar) según las tomas y las opciones. La página de
    apilar (W10) ya lo usa.
  - Procesado (E8): `vista-procesar.js` es la pantalla `#/procesar/<id>`: ejecuta ese script
    paso a paso en la carpeta del proyecto en OPFS, con progreso, registro, cancelar, errores
    explicados, vista previa y descarga del FITS. `motor-compartido.js` reparte el único
    motor entre esta pantalla y la de apilar.
    Las opciones de apilado (E18a: trazas, mejores fotos, bordes, mediana, rechazo) están en
    `apilado.js` y se guardan en `procesado.json` del proyecto.
    Al terminar, `fuera.js` (E18b) dice qué fotos no entraron en el apilado y por qué.
  - Visor (E9): `vista-visor.js` es `#/visor/<id>`: el resultado estirado con zoom y
    desplazamiento por gestos (pellizco, arrastre, doble toque), rueda, botones y teclado.
    La cuenta está en `encuadre.js`, sin DOM.
  - Edición (E10): `vista-editar.js` es `#/editar/<id>`: estirado del resultado (automático,
    asinh, GHT) con deslizadores, vista previa con retardo sobre una copia de 1024 px y
    «Aplicar» a tamaño completo (`editado.fit`, `vista.jpg`, `edicion.json`). Los comandos
    de Siril salen de `edicion.js`, sin DOM.
  - Edición 2 (E11): en la misma pantalla, quitar el gradiente del fondo antes de estirar
    (`subsky`, automático o polinomio), saturación (`satu`) y curvas de tres puntos en RGB,
    luminancia o saturación (`curves`, comando que añade el parche 0012), con la curva
    dibujada con la misma interpolación que Siril.
  - Exportar (E12): `vista-exportar.js` es `#/exportar/<id>`: la imagen editada o la lineal en
    JPG, PNG, TIFF (8, 16 o 32 bits) o FITS, a tamaño original o reducida; «Preparar archivo»
    (Siril lo escribe como `exportar.<ext>`) y después descargar o compartir (Web Share). Los
    comandos salen de `exportar.js`, sin DOM.
  - Ajustes de procesado (E13): tarjeta «Procesado» de la vista de ajustes
    (`vista-ajustes.js`): hilos, memoria para apilar, resolución (completa, mitad, un cuarto),
    16/32 bits y borrar los intermedios. `ajustes.js` (sin DOM) los guarda en `localStorage` y
    los convierte en opciones del script: `setcpu`, `setmem`, `set16bits`/`set32bits` en el paso
    «Preparar» y `seqresample` antes de alinear. La pantalla de procesado los resume con un
    enlace para cambiarlos.
  - Velocidad (H5b): tarjeta **Ajustes → Velocidad** (`vista-velocidad.js`). `velocidad.js` (sin
    DOM) alinea y apila 10 tomas de ejemplo con varios números de hilos, dos veces cada uno (de
    más a menos y de menos a más), y recomienda el más rápido; si otro con menos hilos queda a
    menos del 5 %, ese. La última medida queda en `localStorage` y va en el informe.
  - Memoria (E14): límite de memoria del motor (automático, la cuarta parte de la RAM que dice
    `navigator.deviceMemory`, o 1, 2 o 3 GB) en la misma tarjeta. `app.js` lo pasa al motor
    (`motor.limitarMemoria`) al arrancar y al cambiar los ajustes, y antes de cada procesado le
    dice el espacio libre de verdad del disco del navegador (`motor.espacioLibre`, de
    `navigator.storage.estimate()`). Con el parche 0013, Siril reparte el apilado en bloques y
    elige hilos para no pasar del límite.
  - Errores (E15): `errores.js` (sin DOM) reconoce los fallos habituales de Siril y del
    navegador (sin espacio, sin memoria, motor caído, pocas tomas, sin estrellas, tamaños
    distintos, formato) y dice qué pasó y qué hacer; `pintarFallo()` lo pone en los avisos
    de procesar, editar y exportar. Si el motor se cae (`motor.alCaido`), el chip dice
    «Motor detenido».
  - Idiomas (E15): `idioma.js` con `t('texto {var}', {var})` y `tn(n, uno, varios)`. La
    clave es el propio texto en español; `textos-en.js` lo traduce al inglés. Al arrancar,
    `traducirDom()` traduce el HTML (texto, `title`, `aria-label`, `placeholder`, `alt`), salvo
    lo marcado `translate="no"` (nombres de proyectos y de archivos). El idioma: el del
    navegador (español o, si no, inglés) o el elegido en Ajustes → Idioma (`localStorage`
    `siril-idioma`; cambiarlo recarga la página).
  - Informe (E16): `informe.js` guarda el último fallo que vio la persona (`anotarFallo`, lo
    llaman `pintarFallo`, los avisos y los errores sin capturar). «Copiar datos para un
    informe» (Ajustes → Motor) copia la versión, el navegador, la RAM, el disco, los ajustes y
    ese fallo, sin nombres de proyectos ni de fotos.
  - Catálogos de estrellas (G1): `catalogos.js` descarga del sitio (`catalogos/`, de
    `tools/catalogos-web.sh`) los tres catálogos de KStars al almacén del navegador. Los
    descomprime y comprueba su SHA-256 (`sha256.js`, por trozos) mientras llegan, y otra vez
    ya guardados. Solo cuenta como instalado con la marca `catalogos/instalado.json`.
    `comandosCatalogos()` da los `set core.catalogue_…=/opfs/catalogos/…` para Siril.
    `vista-catalogos.js` (G1b) es la tarjeta **Ajustes → Catálogos de estrellas**: estado,
    descargar (con datos móviles avisa y pide pulsar otra vez; mira antes si cabe), progreso,
    cancelar, comprobar y borrar. Si quedan dañados, se borran.
  - Astrometría (G2): `astrometria.js` arma los pasos de `platesolve` para una foto de móvil:
    la escala sale de la focal equivalente en 35 mm (`escalaCamara`; `CAMARAS` trae las del
    S24 Ultra) y el centro aproximado, de un objeto conocido. Con campos de más de 25°
    (`planResolver`), primero un recorte central y luego la foto entera con el centro hallado
    (`pasoFinal`). `leerSolucion` entiende el registro de Siril; `leerWcs`, la cabecera FITS
    guardada (TAN con SIP), y `pixelACielo`/`cieloAPixel` pasan de una a otra para anotar.
    `vista-astrometria.js` (G2b) es la pantalla **Astrometría** (`#/astrometria/<id>`, desde el
    visor o el proyecto): el objeto cerca del centro se busca con `objetos.js` (sin acentos,
    «m 42», «α Ori»; en inglés, nombres en inglés) en `objetos-cielo.js`, que genera
    `tools/objetos-cielo.py` (no editar a mano). La cámara sale del EXIF de la primera luz con
    `exif.js` (`FocalLengthIn35mmFilm`, JPEG y TIFF/DNG) o se elige. Resuelve con los catálogos
    de G1 y guarda la solución y el WCS en `astrometria.json` del proyecto (resultado.fit no se
    toca). Con eso, el visor anota la foto (G2c): `anotaciones.js` proyecta las líneas de las
    constelaciones, los objetos y las estrellas con nombre a píxeles de `vista.jpg` (las filas
    al revés que el FITS, y escalada si se redujo) y elige qué etiquetas caben; `vista-visor.js`
    lo dibuja en un canvas encima de la imagen, con tres capas que se encienden y apagan.
  - Puntos del fondo a mano (H3): `puntos-fondo.js` es la capa sobre la vista previa de Editar
    (lápiz, dedo o ratón) y la lupa. Los puntos van a `subsky -points=` (parche 0017) como
    fracciones del ancho y el alto.
  - Zona pintada (H3b): `mascara.js` guarda los trazos del lápiz, dibuja la máscara y la escribe como
    FITS de 8 bits (`edicion-mascara.fit`), que usan `curves` y `satu` con `-mask`.
  - Color fotométrico (G3): `color.js` lee el resultado de `pcc` (factores por canal, fondo y
    cuántas estrellas usó, o el fallo). Con la foto resuelta y los catálogos de G1, sin conexión.
    En Editar (G3b), la tarjeta «Color fotométrico» (No / PCC) corre `pcc` al preparar la vista
    previa y al aplicar. Astrometría deja el FITS resuelto (con el WCS) como `resultado.fit`.
  - Deconvolución (G4): `deconvolucion.js` da los comandos de la PSF (`makepsf`) y de la
    deconvolución (`rl`, `sb`, `wiener`) y lee lo que escribe Siril: estrellas de la PSF
    (o el fallo, que hay que comprobar antes de deconvolucionar) y la FWHM de `findstar`.
    En Editar (G4b), la tarjeta «Nitidez» (No / Richardson-Lucy / Wiener, PSF de las estrellas o
    gaussiana) afina la copia de la vista previa una vez y el resultado al aplicar, con barra de
    progreso y «Cancelar».
  - Reducción de ruido (G5): `ruido.js` da el comando `denoise` (NL-Bayes) de cada preajuste
    (Suave, Media, Fuerte; «Más detalle» con DA3D) y lee lo que escribe Siril: el ruido antes y
    después, o el fallo, y el ruido del fondo de `bgnoise`.
    En Editar (G5b), la tarjeta «Ruido» (No / Suave / Media / Fuerte, «Más detalle») limpia la
    copia de la vista previa una vez, dice cuánto ruido queda, y limpia el resultado al aplicar.
  - Acerca de (I2): `vista-acerca.js` (`#/acerca`), créditos y licencias. La lista (`licencias.js`) y los
    textos (`licencias/`) los genera `tools/licencias.py` (no editar a mano).
  - Consola y scripts (H4): `vista-consola.js` (`#/consola/<id>`), con la lógica en `consola.js`. Los
    comandos de Siril están en `comandos-siril.js`, que genera `tools/comandos-siril.py` (no editar a
    mano; volver a generarlo si cambia Siril o un parche toca sus comandos), y sus resúmenes en
    español en `comandos-es.js`. Los scripts guardados van a `scripts/` en OPFS.
  - Historial (G6): `historial.js` da los comandos de la pila de deshacer de Siril (`history`,
    `undo`, `redo`, del parche 0016) y lee lo que escriben: los pasos, o el error.
    En Editar (G6b), `PilaAjustes` apila los ajustes para «Deshacer» y «Rehacer» (Ctrl+Z), y
    las 4 últimas copias reducidas ya preparadas se guardan para no recalcular nitidez ni ruido.
- `motor/` — API JavaScript del motor (`siril.js`) y su Web Worker (W9). El motor compilado
  (`siril-motor.js` y `.wasm`) lo genera `tools/build-siril-web.sh` en `build/siril-web/`.
- `pruebas/` — pruebas automáticas:
  - `motor-simulado.js` (E1): motor falso con la API de siril.js, para probar la interfaz
    sin wasm. Para los estados de error (E15): `SirilSimulado.fallarEn(re, lineas)`,
    `SirilSimulado.caer(razon)` y las marcas de `sessionStorage` `simulado-no-arranca` y
    `simulado-sin-opfs`.
  - `capturas/`: capturas de referencia de `tools/capturas-web.sh`.
  - `proyectos.prueba.js` (E2), `clasificar.prueba.js` (E4), `miniaturas.prueba.js` (E5) y
    `script-siril.prueba.js` (E6, E8), `encuadre.prueba.js` (E9), `edicion.prueba.js` (E10, E11), `exportar.prueba.js` (E12), `ajustes.prueba.js` (E13, E14), `errores.prueba.js` y `textos.prueba.js` (E15) e `informe.prueba.js` (E16) y `catalogos.prueba.js` (G1):
    pruebas unitarias, para `tools/test-proyectos.sh`.
  - `ficheros-prueba.js` (E5): FITS, TIFF y DNG sintéticos para las pruebas de miniaturas y
    las capturas.
- `sw-aislamiento.js` — service worker para GitHub Pages (W12). Pages no deja poner las
  cabeceras COOP/COEP; este las añade y `app/aislamiento.js` lo registra y recarga una vez.
  Va en la raíz del sitio para cubrir `app/` y `motor/`.

Para abrirla en local (hacen falta las cabeceras COOP/COEP para los hilos de wasm):

```sh
tools/build-siril-web.sh
node tools/servidor-web.mjs /app/=web/app /motor/=web/motor:build/siril-web
# → http://127.0.0.1:8090/app/
```

Pruebas: `tools/test-siril-web.sh` (API, W9), `tools/test-pagina-web.sh` (página, W10) y
`tools/capturas-web.sh` (capturas de la interfaz con el motor simulado, E1).
`SITIO=1 tools/test-pagina-web.sh` prueba el sitio publicable como en GitHub Pages (W12).

Publicación (W12): `tools/montar-web.sh` arma `build/sitio`. `.github/workflows/web.yml` lo
compila todo, lo prueba y lo publica en GitHub Pages si está activado con origen "GitHub
Actions". La página publicada está en `…/app/`.

Almacenamiento (W11b): la página trabaja en OPFS, el disco privado del navegador, y si no
está disponible, en memoria. `?almacenamiento=memoria|opfs` lo fuerza.
- En OPFS cada pestaña usa su carpeta `sesion-…`, marcada con un candado (Web Locks).
- Al arrancar se borran las carpetas de pestañas ya cerradas.
- Al terminar de apilar se borran los intermedios (`process/`).
