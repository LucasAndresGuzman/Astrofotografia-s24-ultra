Scripts auxiliares: generación de datos de prueba, prueba en el teléfono vía adb.

- `build-paquete.sh` (C4): monta, verifica con readelf, autoprueba y empaqueta
  `build/paquete/siril-android-arm64.tar.gz`.
- `push-and-run.sh` (C4/C5): en el ordenador, copia el paquete al teléfono por adb, ejecuta
  `probar.sh` y trae el informe a `./informe-galaxy/`.
- `make-wcs.py`: FITS mínimo con WCS en M42 para probar `catsearch` (C3/C4).
- `testdata.py escena`: escena de las tomas para `native/runtime/generar-tomas.c` (C4).
- `test-qemu.sh` (C4b): ejecuta el paquete con qemu-user sobre el sistema real de Android 15
  (imagen oficial del emulador; cargador, bionic, mksh, toybox y awk). Necesita root.
- `lpunpack.py`: extrae particiones lógicas de una partición `super` de Android.
- `setup-emsdk.sh`, `emsdk-env.sh` (W1): Emscripten 7.0.5 para la versión HTML.
- `test-cross-wasm.sh` (W1): prueba del cross-file wasm32 en Node y en Chromium.
- `navegador.mjs` (W1): abre una página en Chromium sin interfaz y devuelve su consola.
- `casts-wasm.py`, `avisos-casts.py` (W4/W6): encuentran punteros a función cuya firma no
  coincide (en wasm abortan). Uso en `native/deps/README.md`.
- `comprueba-png.py`, `fuente-prueba.py` (W6): comprobar un PNG sin bibliotecas externas y
  buscar una fuente libre para las pruebas de texto.
- `build-siril-linux.sh` (A3): siril-cli para Linux, la referencia (`build/siril-linux`).
  Desde E10 compila la misma fuente que la app: `siril/` con `native/patches/` aplicados,
  copiada con rsync a `build/siril-src-linux`.
- `build-siril-wasm.sh` (W7): compila siril-cli para WebAssembly (`build/siril-wasm`).
- `test-siril-wasm.sh` (W7): `--version` y un script de humo en Node; si está el Siril
  nativo de Linux, compara.
- `run-reference-wasm.sh` (W8): pipeline de referencia de A4 en Node (generar-tomas y
  siril-cli en wasm), métricas frente a los límites y frente a Siril de Linux.
- `build-siril-web.sh` (W9): motor web `build/siril-web/siril-motor.{js,wasm}` (libsiril.a +
  `native/puente/siril_puente.c`, módulo ES con WasmFS/OPFS). `DEPURAR=1` añade nombres de
  función a las trazas.
- `servidor-web.mjs` (W9): servidor estático local con COOP/COEP (hilos de wasm) y subidas
  `PUT /subida/…` para las pruebas.
- `test-siril-web.sh` (W9): apila el conjunto de referencia en Chromium por la API
  `web/motor/siril.js`, en memoria y en OPFS, y mide el resultado.
- `test-pagina-web.sh` + `test-pagina-web.mjs` (W10): la página `web/app` de extremo a extremo
  en Chromium (móvil y escritorio): elegir, apilar, cancelar, vista previa, descargas y
  capturas en `build/prueba-pagina/`.
- `regiones-omp.py` (W11): cuenta los argumentos de cada región OpenMP de Siril (IR de LLVM,
  `__kmpc_fork_call`) y falla si alguna supera el límite del runtime de Emscripten (32).
- `medir-web.sh` (W11): tiempos (convert, register, stack) y memoria del apilado en Chromium
  con 1, 2, 4… hilos (`setcpu`), mediana de `REPETICIONES` ejecuciones; `ALMACENAMIENTO=opfs`
  para medir con OPFS. Registros en `build/medir-web/`.
- `pilas-navegador.mjs` (W11): con el protocolo de depuración de Chrome pausa cada Worker de
  una página colgada y vuelca su pila (para cuelgues entre hilos de wasm).
- `futex-troceado.sh` (W11): compila un `emscripten_futex_wait` que espera en trozos de
  200 ms, para que los hilos bloqueados se puedan pausar al depurar. Se enlaza con
  `ENLACE_EXTRA=build/depuracion/futex-troceado.o DEPURAR=1 tools/build-siril-web.sh`.
- `medir-opfs.sh` + `medir-opfs.c` (W11b): microprueba de E/S de WasmFS en memoria y en OPFS
  (Chromium): coste por operación según el tamaño del bloque y efecto del búfer de stdio.
- `montar-web.sh` (W12): monta el sitio publicable en `build/sitio`: app, motor, service worker
  de aislamiento, generador de tomas de ejemplo, catálogos de estrellas (G1) y `version.json`. Lo publica
  `.github/workflows/web.yml`.
- `SITIO=1 test-pagina-web.sh` (W12): prueba ese sitio como lo serviría GitHub Pages, bajo
  `/Astrofotografia-s24-ultra/` y sin cabeceras COOP/COEP (`servidor-web.mjs
  --sin-aislamiento`). En móvil usa las tomas de ejemplo. La prueba de la página usa un perfil
  persistente (OPFS en disco); `INCOGNITO=1` para el modo incógnito y `CHROMIUM=ruta` para
  otro Chrome.
- `capturas-web.sh` + `capturas-web.mjs` (E1): capturas de la interfaz con el motor simulado
  (`web/pruebas/motor-simulado.js`), en móvil y escritorio con los dos temas, y en tableta (H1, solo oscuro). Cada vista y
  tema pasa por 24 estados: apilar (inicio, con fotos, en curso, resultado, error), ajustes,
  proyectos (vacío, lista, error al crear, confirmar borrado) y proyecto (vacío, revisión,
  importando, importado, miniaturas, selección, confirmar quitar) y procesado (listo, error,
  en curso, terminado) y visor (ajustado, zoom, sin resultado). También prueba el flujo
  completo de proyectos (E3: crear, renombrar, borrar y recargar), de importación (E4: 50
  fotos, cancelar a mitad, repetidas y archivos en OPFS) y de tomas (E5: miniaturas de FITS,
  JPEG y DNG fabricados en la página, pasar de tipo y quitar) y de procesado (E8: plan,
  cámara, error, en curso, cancelar y terminado), y los **gestos del visor** (E9: pellizco,
  arrastre y doble toque con toques reales por CDP en móvil; rueda, arrastre y doble clic en
  escritorio; botones y teclado) y de la **edición** (E10: valores por defecto, comando de
  cada deslizador, LP empuja a SP, error de Siril, aplicar, descarga, visor y recargar; E11:
  fondo, saturación y curvas, la curva dibujada y el visor con la edición entera) y de
  **exportar** (E12: opciones y comandos, preparar, compartir con el menú simulado, FITS sin
  compartir, descarga) y de los **ajustes de procesado** (E13: elegirlos, el plan con el paso
  de reducir y los comandos que recibe el motor, valores por defecto) y los **estados de
  error y vacíos** (E15: proyecto que no existe, procesar sin luces, editar y exportar sin
  resultado, importar sin espacio, error al editar y al exportar, motor detenido, motor que
  no arranca y sin disco del navegador) y la **interfaz en inglés** (E15, solo en móvil-oscuro:
  elegir English en Ajustes, diez pantallas en inglés sin ningún texto en español a la vista,
  y volver a Automático) y la tarjeta de **catálogos de estrellas** (G1b, con los falsos de
  `catalogos-prueba.py`: cancelar a medias, descargar, comprobar, un byte cambiado, aviso de
  datos móviles y borrar). Y los **tamaños de ventana** (H1, en escritorio-oscuro): DeX, ventana
  de DeX, tableta vertical y móvil apaisado; que nada se salga y que los paneles se vean a la vez.
  Y los **plegables** (H2): Z Fold cerrado, abierto, en libro y en mesa, y Z Flip en mesa, con el
  pliegue simulado por CDP; que nada lo cruce.
  Las combinaciones corren a la vez, cada una en su navegador (`PARALELO=n`, por defecto los
  núcleos); `SOLO=movil-oscuro` corre una sola. Si la prueba se corta, muestra los errores de
  JavaScript de la página (`PILA=1`: con la pila).
  - Antes de cada captura espera a que se dibujen las miniaturas a la vista.
  - Comprueba la navegación, el tema guardado y que el modo rojo no tiene ningún píxel con
    verde o azul.
  - Compara cada captura con las de referencia de `web/pruebas/capturas/`. `--nuevas` las
    regenera y `SIN_COMPARAR=1` no compara (en CI, donde las fuentes son otras).
- `test-proyectos.sh` + `test-proyectos.mjs` (E2): pruebas unitarias del repositorio de
  proyectos (`web/pruebas/proyectos.prueba.js`), del clasificador de tomas
  (`clasificar.prueba.js`, E4), de las miniaturas (`miniaturas.prueba.js`, E5) y del
  generador de scripts de Siril (`script-siril.prueba.js`, E6 y E8) y del encuadre del visor
  (`encuadre.prueba.js`, E9) y de la edición (`edicion.prueba.js`, E10 y E11), de exportar (`exportar.prueba.js`, E12), de los ajustes (`ajustes.prueba.js`, E13) y de la
  explicación de fallos (`errores.prueba.js`, E15) y de los textos en español e inglés
  (`textos.prueba.js`, E15: todo texto tiene traducción) y del informe para contar fallos
  (`informe.prueba.js`, E16) y de la descarga de catálogos y el SHA-256 por trozos
  (`catalogos.prueba.js`, G1). Los mismos casos corren en
  Node (almacén en memoria) y en Chromium (OPFS real).
- Las pruebas con navegador abren la página con `locale: 'es-ES'` (E15): miran textos en
  español, y la página elige el idioma del navegador.
- `test-procesado-web.sh` + `test-procesado-web.mjs` (E8 y opciones de apilado, E18a): la pantalla de procesado con el
  motor wasm real en Chromium. Crea un proyecto, importa por la interfaz un proyecto
  sintético de `tomas-calibracion.py` (8 luces, 5 oscuras, 5 planas, 5 bias), lo procesa,
  comprueba pasos, vista previa y OPFS, y mide el FITS descargado (viñeteo corregido).
  Después abre el resultado en el visor (E9): tamaño del FITS, doble toque y dos toques
  separados con el reloj real.
  Resultados en `build/prueba-procesado/`.
- `test-edicion-web.sh` + `test-edicion-web.mjs` (E10, E11): la edición con el motor wasm real
  en Chromium frente a siril-cli de Linux. Mueve los deslizadores en 10 casos (automático,
  asinh, GHT; E11: fondo automático y polinomio, saturación, curvas RGB, de saturación y en
  luminancia, y los cuatro pasos juntos), aplica, descarga `editado.fit`, ejecuta los mismos comandos con siril-cli y
  compara píxel a píxel (tolerancia 1e-6, con dos contrapruebas). Comprueba también el retardo de
  la vista previa. Resultados en `build/prueba-edicion/`. Usa `edicion-siril.py`: `lineal`
  fabrica un FITS lineal RGB (fondo, gradiente, nebulosa, estrellas, ruido) y `comparar`
  compara dos FITS.
- `test-exportar-web.sh` + `test-exportar-web.mjs` (E12): exportar con el motor wasm real en
  Chromium: 9 casos (JPG, PNG, TIFF de 8, 16 y 32 bits, FITS, JPG reducido y la imagen lineal
  en PNG y FITS) sobre una imagen de 2400×1600. Chromium abre los JPG y PNG, y
  `exportar-verificar.py` abre cada archivo con Pillow/tifffile/astropy y con ImageMagick y lo
  compara con el FITS de origen (tamaño, bits, orientación y valores; dos contrapruebas).
  Necesita `pip install tifffile astropy` (o los paquetes de Ubuntu) e ImageMagick. Resultados
  en `build/prueba-exportar/`.
- `test-ajustes-web.sh` + `test-ajustes-web.mjs` (E13): los ajustes de procesado con el motor
  wasm real en Chromium. Elige en «Ajustes» 2 hilos, 25 % de memoria, resolución mitad, 16 bits
  y conservar los intermedios (y comprueba que siguen al recargar), procesa un proyecto
  sintético en color de 480×320 y comprueba que Siril los recibió: su registro (`setcpu`,
  `setmem`, `set16bits`, luces de 240×160, memoria del apilado), lo que el motor tiene puesto
  después (hilos, `get core.mem_ratio`, `get core.force_16bit`), el FITS (240×160, 16 bits) y
  que `process/` sigue en OPFS. Contraprueba con los valores por defecto (todos los hilos, 0,9,
  480×320 a 32 bits, sin `process/`). Resultados en `build/prueba-ajustes/`.
- `test-velocidad-web.sh` + `test-velocidad-web.mjs` (H5b): la tarjeta «Velocidad» de Ajustes con
  el motor wasm real, en el sitio tal como se publica (de ahí salen las tomas de ejemplo). Mide y
  comprueba el orden de los `setcpu`, una fila por número de hilos y que con el mínimo tarda más
  que con todos; que «Usar…» cambia el ajuste, que la medida sigue al recargar y va en el
  informe; y que cancelar u ocultar la página a mitad lo deja todo como estaba. Unos 70 s;
  resultados en `build/prueba-velocidad/`.
- `test-beta-web.sh` + `test-beta-web.mjs` (E16): prueba integral de la beta. Recorre, en el
  sitio tal como se publica (`montar-web.sh`, en subcarpeta y sin cabeceras) y con el motor
  real, lo que hará el usuario con fotos de móvil: crear el proyecto, importar, procesar con
  la cámara deducida, visor, editar y aplicar, exportar y descargar. Dos proyectos: 8 JPEG de
  12 MP, y 6 DNG con 3 oscuras. Mide los archivos descargados. Al final (G1b) descarga y
  comprueba los catálogos de estrellas de verdad desde Ajustes, a través del service worker.
  Capturas de cada paso en `build/prueba-beta/`.
- `catalogos-web.sh` (G1): saca de los paquetes de Ubuntu (`kstars-data`,
  `kstars-data-extra-tycho2`) los catálogos de estrellas que Siril usa sin conexión:
  namedstars, unnamedstars y deepstars (Tycho-2), 78 MB. Los comprime con gzip (39 MB) y
  escribe `indice.json` (tamaño y SHA-256) y `LICENCIAS.txt`. Los .deb y los .dat se comprueban
  con SHA-256 fijos; la descarga queda en `build/catalogos-cache`. `montar-web.sh` los pone
  en `catalogos/` del sitio.
- `catalogos-prueba.py` (G1b): catálogos falsos y pequeños (962,8 kB) con el mismo formato,
  para las capturas de la tarjeta de Ajustes. Siempre salen iguales.
- `test-catalogos-web.sh` + `test-catalogos-web.mjs` (G1): en Chromium, descarga los catálogos
  al OPFS con `web/app/catalogos.js` (y los vuelve a comprobar). Con el motor wasm real,
  `conesearch` sobre una imagen con astrometría en las Pléyades: las mismas 307 estrellas que
  siril-cli. Contraprueba: sin los catálogos, ninguna.
- `cielo-real.py` (G2): fotos sintéticas del cielo de verdad para probar la astrometría. Pinta
  una lista de estrellas (CSV con ra, dec y mag, como el de `conesearch -out=`) con proyección
  gnómica, el centro, la escala y el giro pedidos, distorsión radial (`--k1`), gradiente y
  ruido; deja el FITS sin astrometría y la verdad en un JSON. Con `--campo`, la imagen vacía
  con WCS para pedir a Siril las estrellas del campo. Con `--color R,G,B` (G3), en color: cada
  estrella con el color que le da Siril por su B−V (el modelo de `photometric_cc.c`) y toda la
  imagen por esas ganancias, un tinte que la corrección de color tiene que deshacer.
- `test-color-web.sh` + `test-color-web.mjs` (G3): la corrección fotométrica de color (`pcc`)
  con el motor wasm y los catálogos de G1, sobre una foto de Orión (tele 5×) con tinte
  0,8 / 1 / 1,4: los factores tienen que dar 1/ganancia. Luego, los mismos comandos con
  siril-cli si está compilado: factores, fondo y píxeles iguales. Sin siril-cli compara con
  `referencia-pcc.json` (`ACTUALIZAR_REFERENCIA=1` la reescribe). G3b: lo mismo desde la app:
  proyecto con la foto, Astrometría desde la pantalla, Editar con «Color fotométrico: PCC» y
  «Aplicar». siril-cli repite los comandos guardados sobre el `resultado.fit` resuelto por la
  app, y `editado.fit` tiene que ser idéntico.
- `test-deconvolucion-web.sh` + `test-deconvolucion-web.mjs` (G4): la deconvolución con el
  motor wasm sobre la imagen de referencia de A4 (`data/generated/ref/result.fit`; si falta, la
  hace `run-reference.sh`): Richardson-Lucy (con y sin regularización), Split Bregman, Wiener y
  con una PSF gaussiana. Cada caso tiene que afinar las estrellas (FWHM de `findstar`) y dar lo
  mismo que siril-cli: FWHM a 0,02 px, píxeles a 2e-3 como mucho y la luz conservada. También:
  el progreso llega a la página, y cancelar a mitad para enseguida sin tocar la imagen.
  Y (G4b) desde la pantalla Editar: la tarjeta «Nitidez» con Richardson-Lucy en la vista previa
  y al aplicar (`editado.fit` igual que siril-cli), y cancelar «Aplicar» y la vista previa.
- `test-ruido-web.sh` + `test-ruido-web.mjs` (G5): la reducción de ruido con el motor wasm sobre
  la imagen de referencia de A4, con cada preajuste (Suave, Media, Fuerte y Media con DA3D).
  Cada uno tiene que bajar el ruido del fondo (`bgnoise`) sin ensanchar las estrellas, y dar lo
  mismo que siril-cli con los mismos hilos: ruido al 1 % y píxeles a 2e-3 como mucho, con la luz
  conservada. También: el progreso llega a la página, y cancelar a mitad para sin tocar la imagen.
  Y (G5b) desde la pantalla Editar: la tarjeta «Ruido» en la vista previa y al aplicar
  (`editado.fit` igual que siril-cli), con la nitidez Wiener delante, y cancelar los dos.
- `test-historial-web.sh` + `test-historial-web.mjs` (G6): la pila de deshacer de Siril (parche
  0016) con el motor wasm y siril-cli, sobre la imagen de referencia de A4: cinco pasos de
  edición; deshacer 5 tiene que dar la imagen de partida bit a bit, rehacer 5 la editada, y
  deshacer 2 / rehacer 1 las intermedias. Y los errores: apagada por defecto, más pasos de los
  que hay, cargar otra imagen la vacía.
  Y (G6b) en Editar: cinco cambios y cinco «Deshacer» dan la misma vista previa (JPEG) y el
  mismo `editado.fit`, bit a bit, sin rehacer las copias con nitidez y ruido; cinco «Rehacer»,
  los de los cambios.
- `test-consola-web.sh` + `test-consola-web.mjs` (H4): la consola con el motor wasm real; un script
  tecleado en el editor da lo mismo que en siril-cli, y los ajustes no pasan a otras pantallas.
- `comandos-siril.py` (H4): genera `web/app/comandos-siril.js`, los comandos de Siril con su uso, a
  partir del código con parches. `--comprobar` mira que esté al día.
- `licencias.py` (I2): genera `web/app/licencias/` y `web/app/licencias.js`, las licencias de lo que
  lleva la app, copiadas de las fuentes. `--comprobar` (lo usa `test-proyectos.sh`) falla si algo no
  está al día o si el motor lleva algo sin declarar. Ver `docs/notas/i2-licencias.md`.
- `objetos-cielo.py` (G2b): genera `web/app/objetos-cielo.js`, los objetos para elegir el centro
  aproximado de la astrometría: Messier, estrellas con nombre y constelaciones de los datos de
  anotación de Siril (`siril/data`), con nombres en español, más objetos australes y muy
  fotografiados, y (G2c) las líneas de las constelaciones, la magnitud y el diámetro para
  anotar la imagen. Con `--comprobar` dice si el módulo está al día (lo usa `test-proyectos.sh`).
- `test-astrometria-web.sh` + `test-astrometria-web.mjs` (G2): el conjunto de referencia de la
  astrometría, resuelto con el motor wasm real en Chromium. Tres fotos del cielo de verdad
  (tele 5× en Orión, tele 3× entre las Pléyades y las Híades girada 175°, principal 1× de
  90° × 67°), con distorsión de lente; las estrellas salen de los catálogos de G1 con
  `conesearch`. Se resuelven con el plan de `web/app/astrometria.js` partiendo de un objeto
  conocido a 4–7° del centro (M42, M45, Betelgeuse) y la focal de fábrica de la cámara, y se
  comparan con la verdad: centro, escala, giro y dónde pone el WCS guardado las estrellas
  brillantes. Al final (G2b), la pantalla Astrometría de la página: un proyecto con la foto
  de la principal y una luz con EXIF de S24 Ultra; cámara del EXIF, «betel», resolver, la
  solución en pantalla y en `astrometria.json`, y que siga al recargar. Luego (G2c), Siril hace
  `vista.jpg` reducida y el visor la anota: las estrellas con nombre tienen que caer sobre las
  de la imagen (a menos de 0,5 px de mediana) y las capas apagadas se recuerdan.
- `tomas-movil.py` (E16): fotos sintéticas de móvil (JPEG en color y DNG Bayer con oscuras):
  cielo con contaminación lumínica, estrellas de colores, y deriva y giro entre tomas.
- `test-memoria-web.sh` + `test-memoria-web.mjs` (E14): 60 tomas de 12 MP con el motor wasm
  real en Chromium, que dice tener 4 GB de RAM (límite automático: 1024 MB). Las importa y
  procesa desde la interfaz midiendo `memoria()` cada segundo. Comprueba que el montón de wasm
  no pasa del límite, lo que dice Siril (memoria y bloques del apilado) y que no se queja del
  disco. Contrapruebas: sin límite, el mismo apilado usa más memoria y el montón pasa de
  1024 MB; con 500 MB de disco, `seqresample` se niega. Necesita unos 7 GB de disco y tarda
  ~3 min. Resultados en `build/prueba-memoria/` (`memoria.json` con las medidas, registros).
  Usa:
  - `tomas-grandes.py`: genera N tomas mono de 16 bits con estrellas, rápido (60 de
    4000×3000 en ~20 s): `python3 tools/tomas-grandes.py dir --luces 60 --tamano 4000x3000`.
- `test-scripts-siril.sh` (E6): ejecuta con siril-cli de Linux los scripts que genera la app
  para 6 combinaciones de tomas y opciones (E13: a la mitad de resolución y en 16 bits), sobre proyectos sintéticos, y comprueba que la
  calibración quita el viñeteo (y una contraprueba sin calibrar). Usa:
  - `tomas-calibracion.py`: genera un proyecto sintético (lights, darks, flats, biases; mono
    o Bayer RGGB) con offset, corriente oscura, píxeles calientes y viñeteo, y mide el
    viñeteo que queda en un resultado;
  - `script-siril.mjs`: escribe el script de `web/app/script-siril.js` para unas opciones en
    JSON (`node tools/script-siril.mjs '{"tomas":{"lights":20}}' > x.ssf`).
