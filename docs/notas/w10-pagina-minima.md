# W10 · Página mínima (2026-12-13)

**Hecho cuando:** prueba de extremo a extremo en Chromium con capturas. ✅

`web/app/` es la primera pantalla de la interfaz común: elegir fotos, apilar, ver el
resultado y descargarlo. HTML, CSS y JS sin frameworks ni compilación, tema oscuro y diseño
para móvil primero.

## La página

1. **Fotos**: botón o arrastrar y soltar. Las fotos se escriben en el motor (`lights/`) al
   elegirlas, con nombres saneados. Muestra el número de fotos y su tamaño. Si alguna es
   RAW/DNG, marca sola la casilla "Revelar color (debayer)".
2. **Apilar**: el pipeline de referencia de A4 comando a comando (`convert`, con `-debayer`
   si está marcado, `register`, `stack` con rechazo sigma). Cuatro etapas con su estado,
   barra de progreso con el texto de Siril y botón **Cancelar**. Si un comando falla, el
   aviso muestra las últimas líneas del registro de ese comando.
3. **Resultado**: Siril genera la vista previa (`autostretch`, `savejpg`, reducida a 2048 px
   si es más grande). Muestra tamaño, fotos alineadas y tiempo. Dos descargas:
   - `apilado.fit`: lineal, 32 bits;
   - `apilado-estirado.png`: 16 bits.

El registro completo de Siril está en un desplegable. `web/app/motor.js` es el único punto
que sabe de dónde sale el motor. En el navegador es `MotorSiril` (W9). En la app Android, el
WebView expondrá `globalThis.SirilNativo` con la misma API. `?almacenamiento=opfs` usa OPFS
en vez de memoria; no hay opción visible mientras OPFS sea lento (W11). Desde W11b OPFS es
el almacenamiento por defecto (ver `w11b-opfs-rapido.md`).

## Prueba

`tools/test-pagina-web.sh` sirve `web/app` y el motor con `tools/servidor-web.mjs`. Con
Playwright (`tools/test-pagina-web.mjs`) recorre la página en dos vistas:
- móvil: 412×915, táctil;
- escritorio: 1280×900.

Ambas con densidad 2. En cada vista:

- motor listo (1,7 s la primera vez, con la descarga del wasm de 17 MB; 0,4 s después) y
  "Apilar" desactivado sin fotos;
- elige las 20 tomas de W8 con el selector: "20 fotos · 230.5 MB", debayer desmarcado;
- (escritorio) apilar y **cancelar** durante la alineación: aviso "Apilado cancelado.", sin
  resultado, la etapa vuelve a pendiente, y luego se apila de nuevo sin problemas;
- apilado en 11–12 s: "1200×800 px · 20 de 20 fotos alineadas";
- vista previa analizada en un canvas: 1200×800, fondo estirado (media 64,7 de 255) y 607
  píxeles de estrellas por encima de 200;
- las dos descargas (eventos `download` reales);
- ningún error en la consola.

Después, fuera del navegador: el PNG es de 1200×800 en RGB de 16 bits, y el FITS descargado
cumple los límites de `limits.json` (mejora ×6,38, píxeles calientes 0,0595), con las mismas
métricas que W8. Los errores de alineación no se miden aquí: hacen falta la `.seq`, que la
página no descarga, y ya los cubre W9 con la misma API. Total: ~37 s.

Capturas (de `build/prueba-pagina/`, reducidas):
- `w10/movil-apilando.jpg`
- `w10/movil-resultado.jpg`
- `w10/escritorio-cancelado.jpg`

![Móvil, resultado](w10/movil-resultado.jpg)

## Ajustes tras ver las capturas

- El servidor de prueba devolvía la lista JSON de la carpeta en lugar de su `index.html`.
- Al cancelar, la etapa interrumpida salía en rojo como un error y la barra se quedaba a
  medias: ahora vuelve a pendiente y la barra se oculta (el aviso ya lo dice).
- "Vista previa" no cabía en una línea en el móvil: la etapa se llama "Vista".

## Pendiente

- Probada solo con FITS: el camino RAW/DNG con debayer queda para la prueba en el Galaxy
  (W12/C5); el conjunto de referencia no tiene RAW con estrellas.
- Las fotos se copian enteras a la memoria del motor: con muchas tomas de 50 MP no cabe
  (límite de 4 GB de wasm). Depende de que OPFS sea rápido (W11).
- Tema rojo nocturno, navegación y capturas de referencia: E1.
