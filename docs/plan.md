# Plan de trabajo: 75 bloques de 30 minutos (+12 de la versión HTML)

Versión publicada: https://claude.ai/artifact/KopNRC9mn8PgnnYEVMMzti

👤 = necesita al usuario · ⚠️ = puede necesitar un segundo bloque

## Etapa A · Entorno y referencia (Preparación)

Dejar listo el repositorio, las herramientas y un resultado de referencia de Siril en Linux contra el que comparar todo lo demás.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| A1 | **Repositorio y estructura** 👤<br>Crear la estructura: siril/ como submódulo de un fork, native/, android/, docs/, licencia GPL‑3, README y PROGRESO.md. | Primer commit subido a tu repositorio. |
| A2 | **Acceso de red y SDK Android** 👤<br>Pedir los dominios bloqueados; instalar cmdline-tools, NDK r27, plataforma 35 y build-tools. | sdkmanager lista el NDK instalado. |
| A3 | **Siril nativo en Linux** ⚠️<br>Instalar dependencias del sistema y compilar siril-cli sin GTK (-Dgtk=false). | siril-cli --version responde. |
| A4 | **Datos de prueba y resultado de referencia**<br>Generar 20 tomas sintéticas con estrellas, ruido y píxeles calientes; ejecutar convert, register y stack. | Imagen de referencia y métricas (ruido, estrellas) guardadas. |
| A5 | **Guardar el entorno**<br>Script de preparación del entorno e integración continua que compile Siril para Linux en cada push. | La integración continua pasa en verde. |
| A6 | **Toolchain Meson para Android**<br>Archivo cross-file aarch64-linux-android (API 29) y prueba con un programa C mínimo. | readelf muestra un ELF ARM64 para Android. |

## Etapa B · Dependencias para Android (Fase 0 del informe)

Compilar con el NDK cada biblioteca que necesita el núcleo de Siril, en un prefijo por arquitectura.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| B1 | **Sistema de recetas**<br>build-deps.sh: descargas con suma de verificación, caché y prefijo arm64-v8a. | Una receta de prueba compila e instala en el prefijo. |
| B2 | **libffi, pcre2 y proxy-libintl**<br>Requisitos previos de glib. | Las tres en el prefijo con su archivo .pc. |
| B3 | **glib-2.0** ⚠️<br>Compilación cruzada con Meson y parches conocidos para Android. | libglib, gio y gobject enlazan. |
| B4 | **cfitsio y wcslib**<br>Lectura FITS y coordenadas astrométricas. | Las dos compilan y pasan su prueba mínima. |
| B5 | **GSL y FFTW3**<br>FFTW en simple y doble precisión con NEON y OpenMP. | Bibliotecas en el prefijo. |
| B6 | **lcms2, yyjson e imágenes**<br>libjpeg-turbo, libpng y libtiff. | Todas en el prefijo. |
| B7 | **LibRaw**<br>Lectura de RAW y DNG. | Lee un DNG de prueba. |
| B8 | **OpenCV** ⚠️<br>Integrar el SDK oficial de OpenCV para Android (módulos core, imgproc, calib3d, features2d). | Siril encuentra OpenCV en la configuración. |
| B9 | **Auditoría del prefijo**<br>Script que lista arquitecturas, símbolos sin resolver y tamaños. | Informe sin símbolos pendientes. |
| B10 | **pixman, freetype y cairo** (añadido en C1)<br>cairo es obligatorio para los gráficos de Siril y para kplot. | cairo enlaza y dibuja un PNG en la prueba de Linux. |
| B11 | **fribidi, harfbuzz, expat, fontconfig y pango** (añadido en C1)<br>Texto de los gráficos. | pangocairo enlaza; la auditoría B9 sigue sin símbolos pendientes. |

## Etapa C · siril-cli en el teléfono (Fase 0 del informe)

El motor de Siril, sin cambios de lógica, funcionando como programa de línea de comandos en tu Galaxy.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| C1 | **Opciones de compilación**<br>Revisar meson.build: desactivar GTK, ffmpeg, ffms2, libgit2, curl, exiv2, heif, jxl y XISF. Lista de parches previstos. | Documento de configuración en docs/. |
| C2 | **Primer intento de compilación** ⚠️<br>Configurar Siril con el cross-file y recoger todos los errores. | Lista de errores clasificada. |
| C3 | **Revisión para la ejecución** (replanificado tras C2)<br>Rutas (HOME, XDG, TMPDIR), datos de share/siril, memoria y CPU en OS_utils, locales. | Lista de ajustes aplicados o anotados para C4. |
| C4 | **Paquete de prueba**<br>Empaquetar binario y datos; script push-and-run.sh para adb. | Archivo .tar listo y verificado con readelf. |
| C4b | **Prueba con qemu-user** (añadido)<br>Ejecutar el paquete de Android en la nube con qemu-user y el linker64/bionic de una imagen de sistema oficial. | probar.sh pasa (o los fallos quedan localizados) antes de C5. |
| C5 | **Prueba en tu Galaxy** 👤<br>Tú ejecutas el script (o me conectas tu ordenador) con 20 fotos. | siril-cli apila en el teléfono. Hito: fase 0 completa. |
| C6 | **Correcciones del dispositivo**<br>Arreglar lo que falle en el teléfono real. | El script de referencia termina sin errores en el Galaxy. |

> C2 terminó con siril-cli ya enlazado para ARM64 (el objetivo del antiguo C5), así que los
> antiguos C3-C5 (parches de compilación) se sustituyeron por una sola revisión (C3).

## Etapa W · Versión HTML: Siril en WebAssembly (añadida el 2026-12-12)

El mismo motor compilado con Emscripten para el navegador (web, Chrome del Galaxy, PC). Se hace
antes de C5. Decisión: **una sola interfaz HTML** para la web y para la app (ver etapas D y E).
Se verifica entera en la nube con Chromium sin interfaz (Playwright), sin depender del teléfono.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| W1 | **Emscripten y cross-file**<br>emsdk con versión fija, cross-file de Meson para wasm32 y prueba mínima en C. | El programa de prueba corre en Node y en Chromium sin interfaz. |
| W2 | **Recetas para wasm32**<br>build-deps.sh con ABI wasm32: zlib, libpng, libjpeg-turbo, libtiff, lcms2, yyjson. | Las bibliotecas en el prefijo wasm32 con su prueba mínima. |
| W3 | **Ciencia: cfitsio, GSL y FFTW** | Las tres en el prefijo y su prueba pasa en Node. |
| W4 | **glib** ⚠️<br>libffi (puerto wasm32), pcre2, proxy-libintl y glib. | gobject y gio enlazan; prueba mínima en Node. |
| W5 | **LibRaw y OpenCV** ⚠️<br>OpenCV con su propio soporte de Emscripten (core, imgproc, calib3d, features2d). | Lee el DNG de prueba; Siril encontraría OpenCV. |
| W6 | **Texto y gráficos**<br>pixman, freetype, cairo, fribidi, harfbuzz, expat, fontconfig y pango. | pangocairo dibuja un PNG con texto en Node. |
| W7 | **Siril para wasm** ⚠️<br>Configurar y compilar siril-cli (sin OpenMP al principio); parches para el navegador. | siril-cli.wasm responde a --version en Node. |
| W8 | **Referencia en Node**<br>El pipeline de A4 con las 20 tomas (generar-tomas también en wasm). | Mismas métricas que en Linux, dentro de los límites. |
| W9 | **Puente JavaScript**<br>Motor en un Web Worker, sistema de archivos del navegador (OPFS) y API de comandos con registro y progreso. | Prueba en Chromium: apila por la API. |
| W10 | **Página mínima**<br>Elegir fotos, apilar, ver y descargar el resultado. Base de la interfaz común. | Prueba de extremo a extremo en Chromium con capturas. |
| W11 | **Hilos y memoria**<br>Aislamiento entre orígenes (COOP/COEP) para los hilos en el navegador, límites de memoria. (Las dependencias ya se compilan con pthreads desde W4.) | Tiempos y memoria medidos; usa varios núcleos. |
| W11b | **OPFS rápido**<br>Averiguar por qué OPFS es ~24× más lento que la memoria (W9) y corregirlo: trabajar en memoria y copiar a OPFS solo entradas y resultados, E/S por bloques grandes o un backend propio. Así las tomas no ocupan el montón de wasm en el móvil. | Apilado en OPFS a menos de 2× el tiempo en memoria, mismas métricas. |
| W12 | **Publicación web** 👤<br>GitHub Pages con integración continua; prueba en el Chrome de tu Galaxy. | La página funciona en tu navegador. |

## Etapa D · Núcleo como biblioteca y puente JNI (Fase 1 del informe)

Convertir el motor en libsiril.so y controlarlo desde Kotlin con el lenguaje de comandos de Siril.

> Decisión del 2026-12-12: la interfaz es la HTML de la etapa W. La app la muestra en una
> WebView y el puente JNI se expone a JavaScript con la misma API que el Web Worker de W9, así
> la interfaz no sabe si el motor es nativo o wasm. D5-D9 se adaptan a eso.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| D1 | **libsiril.so**<br>Destino de biblioteca compartida sin main(); símbolos exportados. | La .so carga con dlopen en una prueba. |
| D2 | **gui_iface para Android**<br>Implementación que envía log y progreso a funciones de retorno, a partir de headless_stubs. | Mensajes de log capturados en la prueba. |
| D3 | **API C mínima**<br>siril_mobile.h: init(carpetas, hilos), exec(comando), cancel(), last_error(). | Prueba en Linux: apila el conjunto de referencia por la API. |
| D4 | **Proyecto Android base**<br>Gradle con módulos app y core, Kotlin, minSdk 29, targetSdk 35. | assembleDebug genera un APK. |
| D5 | **Puente JNI**<br>SirilNative.kt y código C del puente; .so en jniLibs; comando "version". | Prueba JVM del puente simulado pasa. |
| D6 | **Log y progreso a Kotlin**<br>Funciones de retorno JNI convertidas en Flow de Kotlin. | La prueba recibe progreso 0→100 %. |
| D7 | **Hilos, cancelación y errores**<br>Ejecución en hilo dedicado, cancelación segura, errores como excepciones Kotlin. | Cancelar a mitad deja el estado limpio. |
| D8 | **Vista previa**<br>Función nativa que devuelve la imagen actual reducida en RGBA a un Bitmap. | Prueba que compara la vista previa con la referencia. |
| D9 | **APK de prueba técnica** 👤<br>Pantalla mínima que ejecuta un script de apilado. Te paso el APK. | Funciona en tu Galaxy. Hito: fase 1 completa. |

## Etapa E · App mínima de procesado (Fase 2 del informe)

La primera versión usable: importar fotos, calibrar, alinear, apilar, estirar y exportar desde el teléfono.

> Decisión del 2026-12-12: pantallas en HTML compartidas con la web (no Compose). Las capturas
> automáticas se hacen con Playwright/Chromium en vez de Roborazzi; lo propio de Android
> (selector de archivos, servicio en segundo plano, galería) va por el puente de la etapa D.
>
> Decisión del 2026-12-14: **C5, C6 y la etapa D quedan en pausa** y la etapa E se hace antes,
> en la web (la que está publicada en GitHub Pages), con el motor wasm. Cada bloque se termina
> y se prueba en Chromium; el usuario lo puede probar en el Chrome del Galaxy cuando quiera.
> Lo que solo tiene sentido en la app se aparta para después de D: E7 entero (servicio en
> primer plano), el selector del sistema (SAF) de E4 y la galería de E12. E6 se escribe en
> JavaScript en vez de Kotlin, y la beta E16 es la web publicada.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| E1 | **Arquitectura y tema**<br>Navegación de la interfaz HTML, tema oscuro y rojo nocturno; capturas automáticas con Playwright (móvil y escritorio). | Capturas de referencia generadas. |
| E2 | **Modelo de proyecto**<br>Proyectos con carpetas lights, darks, flats y bias en almacenamiento interno (en la web, OPFS). | Pruebas unitarias del repositorio de datos. |
| E3 | **Pantalla de proyectos**<br>Lista, crear, renombrar y borrar. | Captura y prueba de interfaz pasan. |
| E4 | **Importación de fotos**<br>Selector múltiple (en la web, el del navegador; SAF tras D), copia con progreso, clasificación por tipo. | Importa 50 archivos en la prueba. |
| E5 | **Pantalla del proyecto**<br>Recuento por tipo y miniaturas (incluida la vista previa de los DNG). | Captura de pantalla correcta. |
| E6 | **Generador de scripts**<br>Módulo JavaScript que construye la secuencia de comandos de Siril según las opciones elegidas. | 12 casos de prueba con el script esperado. |
| E7 | **Ejecución en segundo plano** (después de D)<br>Servicio en primer plano y WorkManager con notificación de progreso. | El proceso sigue con la app en segundo plano. |
| E8 | **Pantalla de procesado**<br>Pasos, progreso, registro desplegable y botón cancelar. | Captura en estados: en curso, error y terminado. |
| E9 | **Visor**<br>Zoom y desplazamiento con gestos; vista previa estirada. | Prueba de gestos pasa. |
| E10 | **Edición 1: estirado**<br>Autostretch, asinh y GHT con deslizadores y vista previa con retardo. | Resultado igual al de siril-cli con los mismos valores. |
| E11 | **Edición 2: fondo y color**<br>Extracción de gradiente, saturación y curvas. | Ídem. |
| E12 | **Exportar y compartir**<br>TIFF, PNG, JPG y FITS; menú compartir (Web Share) y, tras D, galería del sistema. | Los cuatro formatos se abren correctamente. |
| E13 | **Ajustes**<br>Hilos, RAM máxima, resolución, 16/32 bits, borrar intermedios. | Los valores llegan a Siril (setmem, setcpu). |
| E14 | **Memoria** ⚠️<br>Leer la RAM disponible del sistema y adaptar el procesado por bloques. | Apila 60 tomas de 12 MP en la prueba sin superar el límite. |
| E15 | **Errores, vacíos y textos**<br>Estados vacíos, mensajes de error útiles; español e inglés. | Capturas de todos los estados. |
| E16 | **Beta 1** 👤<br>Prueba integral de la web publicada (el APK firmado, tras D). | Tú lo pruebas con tus propias fotos. |
| E17 | **Correcciones de la beta 1**<br>Arreglar lo que reportes. | Lista de incidencias cerrada. |
| E18 | **Reserva**<br>Bloque de margen para lo que quede pendiente. | Hito: fase 2 completa. |

## Etapa F · Captura y apilado en vivo (Fase 3 del informe)

Disparar las tomas desde la app con control manual y ver crecer la imagen apilada en tiempo real.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| F1 | **Capacidades de la cámara** 👤<br>Permisos, lista de cámaras, soporte RAW, rango de exposición e ISO. | Pantalla con las capacidades de tu modelo. |
| F2 | **Captura RAW manual**<br>Sesión Camera2: un DNG con exposición, ISO y foco a infinito. | Guarda un DNG válido en el proyecto. |
| F3 | **Series de tomas**<br>Intervalómetro: número de tomas, pausa y tipo (light, dark, flat, bias). | Prueba de la lógica de la serie. |
| F4 | **Pantalla de captura**<br>Vista previa, controles manuales, modo rojo, pantalla encendida y brillo mínimo. | Capturas de pantalla. |
| F5 | **Apilado en vivo en Siril**<br>Conectar los comandos del módulo livestacking al puente. | Apila en vivo el conjunto de prueba en Linux. |
| F6 | **Captura → apilado en vivo**<br>Cada DNG nuevo entra en el apilado y la vista previa se actualiza. | Prueba de extremo a extremo con tomas simuladas. |
| F7 | **Temperatura y batería**<br>Estado térmico del sistema: pausar si se calienta; aviso de batería baja. | Prueba con estados térmicos simulados. |
| F8 | **Beta 2: prueba de campo** 👤<br>APK para una noche de prueba con trípode. | Tú me envías el resultado y las incidencias. |
| F9 | **Correcciones**<br>Arreglar lo que salga de la prueba de campo. | Hito: fase 3 completa. |

## Etapa G · Edición avanzada (Fase 4 del informe)

Las herramientas que en el informe quedaban para la v2: astrometría, color fotométrico, deconvolución y ruido.

> Decisión del 2026-12-18: mientras la beta 1 (E16) espera la prueba del usuario, y la etapa F
> necesita la app (Camera2, tras D), la etapa G se hace antes, en la web, con el motor wasm.
> G1 en la web: los catálogos se publican con el sitio (`catalogos/`, de los paquetes de
> Ubuntu de KStars) y se descargan al almacén del navegador. Bastan namedstars, unnamedstars
> y Tycho-2 (78 MB): NOMAD (1,4 GB) es opcional con el parche 0014.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| G1 | **Catálogos locales**<br>Gestor de descarga por Wi‑Fi de catálogos para astrometría sin conexión. | Catálogo descargado y verificado. |
| G2 | **Astrometría**<br>Resolver la placa y anotar objetos sobre la imagen. | Resuelve el conjunto de referencia. |
| G3 | **Color fotométrico**<br>PCC y SPCC desde la app. | Mismo resultado que siril-cli. |
| G4 | **Deconvolución**<br>PSF y deconvolución en segundo plano. | Prueba con la imagen de referencia. |
| G5 | **Reducción de ruido**<br>Comando de reducción de ruido de Siril con preajustes. | Ídem. |
| G6 | **Historial y deshacer**<br>Pila de deshacer usando la de Siril. | Deshacer 5 pasos restaura la imagen exacta. |

## Etapa H · Adaptación Galaxy (Fase 4 del informe)

Aprovechar lo que distingue a un Galaxy: DeX, plegables y S Pen.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| H1 | **Pantallas grandes y DeX**<br>Diseños adaptativos por tamaño de ventana: paneles como en escritorio. | Capturas en móvil, tableta y escritorio. |
| H2 | **Plegables**<br>Postura del dispositivo: visor en una mitad, controles en la otra. | Capturas simuladas de Z Fold. |
| H3 | **S Pen**<br>Puntos de muestra de fondo y máscaras con el lápiz, con vista flotante. | Prueba de entrada tipo lápiz. |
| H4 | **Consola y scripts**<br>Consola de comandos y editor de scripts para el modo DeX. | Ejecuta un script escrito a mano. |
| H5 | **Rendimiento** 👤<br>Medir y ajustar hilos de OpenMP para los núcleos grandes. | Tiempos antes y después documentados. |

## Etapa I · Publicación (Cierre)

Preparar la app para F-Droid y Google Play, cumpliendo la GPL‑3.

| Bloque | Trabajo | Hecho cuando |
|---|---|---|
| I1 | **Compilación de publicación**<br>Reglas R8 para JNI, solo arm64, bibliotecas reducidas. | APK de publicación sin errores al arrancar. |
| I2 | **Licencias y créditos**<br>Pantalla "Acerca de" con las licencias de terceros de Siril; metadatos para F-Droid. | Revisión de licencias completa. |
| I3 | **Ficha de tienda** 👤<br>Textos, capturas automáticas y política de privacidad. | Material listo para subir. |
| I4 | **Integración continua y actualizaciones**<br>Compilación de publicación en cada etiqueta; script para traer cambios nuevos de Siril. | Una actualización de Siril aplicada sin conflictos. |
| I5 | **Documentación y contacto**<br>Guía de uso y borrador de mensaje al equipo free-astro para coordinar el port. | Documentos en docs/. |
