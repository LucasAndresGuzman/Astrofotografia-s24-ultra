# Beta 1 · Guía de prueba

La web: **https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/**

Hay que abrirla en **Chrome del Galaxy**. Abajo del todo, el pie dice qué versión estás
probando (por ejemplo `· web b57dbbb`).

La idea es usarla como la usarías de verdad, con **tus propias fotos del cielo**, y apuntar lo
que falle, lo que confunda y lo que sea lento. No hace falta probarlo todo de una vez.

## Antes de salir: las fotos

Lo que mejor funciona con el S24 Ultra:

- **Trípode**, y el temporizador de 2 s o un mando, para no mover el móvil al disparar.
- **Modo Pro**:
  - enfoque manual a infinito;
  - ISO 800–3200;
  - entre 10 y 30 s de exposición (más tiempo hace estelas sin montura);
  - balance de blancos fijo.
  - Si puedes, guarda también en **RAW** (DNG): está en los ajustes de la cámara, en los
    formatos de imagen.
- **De 15 a 30 fotos de luz**, todas iguales, del mismo trozo de cielo.
- Opcional:
  - **10–20 oscuras**: las mismas fotos con la lente tapada, al terminar, con la misma ISO,
    exposición y temperatura.
  - **10–20 planas**: una pantalla blanca uniforme delante del objetivo, sin que llegue a quemarse.
  - **10–20 bias**: la lente tapada, con la misma ISO y la exposición más corta.
  - Todas en RAW (DNG) y sin recortar, igual que las de luz. Se importan en el proyecto, con
    **Añadir darks, flats o bias**.

También vale **cualquier foto nocturna** que ya tengas, en JPEG o en DNG. Y si no tienes ninguna
a mano, la vista Apilar tiene el botón **«Probar con 20 tomas de ejemplo»**.

## Qué probar

Marca lo que vayas viendo. Cada punto es independiente.

### 1. Arranque e idioma
- [ ] La página carga y arriba sale «Motor listo».
- [ ] Sale en español (o en inglés si tu Chrome está en inglés).
- [ ] En **Ajustes → Idioma** cambia a English y vuelve a Automático.
- [ ] El **modo rojo** (la luna, arriba a la derecha): todo en rojo, también las imágenes.

### 2. Proyecto e importar
- [ ] **Proyectos → Nuevo proyecto**, con un nombre.
- [ ] **Importar** las fotos de la galería o de *Mis archivos*: varias a la vez.
- [ ] En la revisión, ¿acierta el tipo de cada foto (luz, oscura, plana, bias)? Si no, ¿se
  cambia bien a mano?
- [ ] Copia con progreso. ¿Cuánto tarda con tus fotos?
- [ ] Miniaturas: ¿salen las de JPEG y las de DNG?
- [ ] Elegir varias tocando las miniaturas, pasarlas a otro tipo y quitarlas.

### 3. Procesar
- [ ] **Procesar**: ¿deduce bien la cámara («JPEG/TIFF» para JPEG, «RAW color» para DNG)?
- [ ] El plan de pasos tiene sentido.
- [ ] Procesa hasta el final. **Apunta cuánto tarda** y cuántas luces alinea («N de N luces
  alineadas»).
- [ ] Prueba también a **cancelar** a mitad.
- [ ] Con fotos de 50 o 200 MP: **Ajustes → Resolución → Mitad**. ¿Aguanta Chrome sin cerrarse?

### 4. Ver, editar y exportar
- [ ] **Visor**: pellizcar, arrastrar y doble toque.
- [ ] **Editar**: estirado (automático, asinh, GHT), quitar el fondo, saturación y curvas.
  ¿La vista previa responde rápido? ¿«Aplicar» funciona?
  - Consejo: con contaminación lumínica, **Fondo → Automático** quita el degradado naranja.
- [ ] **Exportar**:
  - JPG para compartir. **Compartir** a WhatsApp o Google Fotos: ¿llega bien?
  - PNG, TIFF o FITS. **Descargar**: ¿se abren en otra app?

### 5. Que no se pierda nada
- [ ] Cierra Chrome del todo y vuelve: ¿siguen los proyectos y los resultados?
- [ ] **Ajustes → Motor**: ¿qué dice en «Memoria» y «Límite»?

### 6. Extra (G1, para la astrometría que viene): catálogos de estrellas
- [ ] Con Wi‑Fi: **Ajustes → Catálogos de estrellas → Descargar (39,4 MB)**. ¿Cuánto tarda?
  ¿Dice luego «Descargados el …: 78,6 MB»?
- [ ] **Comprobar**: ¿sale «Comprobados: están bien»?
- [ ] Cierra Chrome y vuelve: ¿siguen descargados?
- [ ] Si lo pruebas con datos móviles, primero tiene que avisarte y pedir que pulses otra vez.

### 7. Extra (G2): astrometría
Con los catálogos descargados y un proyecto procesado:
- [ ] En el visor (o en el proyecto), **Astrometría**.
- [ ] En **¿Qué hay cerca del centro?**, escribe lo que fotografiaste (por ejemplo «orion»,
  «m42», «cruz del sur», «tres marias») y elige de la lista.
- [ ] **Cámara**: ¿sale «Según la foto (SM-S928…): … mm equivalentes» y la cámara marcada
  (0,6×, 1×, 3× o 5×)? Con DNG o JPEG del Galaxy debería.
- [ ] **Resolver**: ¿cuánto tarda? ¿El centro que da tiene sentido? Si falla, ¿se entiende
  qué hacer? Cuéntame qué objeto elegiste, la cámara y el error.
- [ ] Vuelve al **visor**: ¿salen las constelaciones, los objetos y las estrellas encima de la
  foto, y en su sitio? Prueba a acercar y a apagar y encender **Constelaciones**, **Objetos** y
  **Estrellas**. Una captura me sirve mucho.

## Cómo contarme lo que falle

Para cada cosa, en el chat:

1. **Qué hiciste** (los pasos), **qué esperabas** y **qué pasó**.
2. Una **captura de pantalla** si se ve algo raro.
3. Si salió un error: **Ajustes → Motor → «Copiar datos para un informe»** y pégalo en el
   mensaje. Lleva la versión, el navegador, la memoria y el último error, pero no los nombres
   de tus proyectos ni de tus fotos.
4. Si falló al procesar: en Procesar, despliega **Registro** y copia las últimas líneas.

También cuenta lo que no es un fallo pero molesta: textos que no se entienden, botones que
cuesta encontrar, esperas largas. Va todo a la lista de E17.

## Lista de incidencias (E17)

| # | Qué pasa | Dónde | Estado |
|---|---|---|---|
| | *(se rellena con lo que reportes)* | | |
