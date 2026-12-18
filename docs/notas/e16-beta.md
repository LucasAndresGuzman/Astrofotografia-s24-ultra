# E16 · Beta 1

Plan: «Prueba integral de la web publicada (el APK firmado, tras D)».
Hecho cuando: «Tú lo pruebas con tus propias fotos» (👤).

Este bloque lo cierra el usuario. Mi parte:

- comprobar antes, de punta a punta, el recorrido que hará con fotos de móvil;
- dejarle una guía de prueba;
- darle una forma fácil de contar los fallos.

## Recorrido completo con fotos de móvil

Hasta ahora, todas las pruebas con el motor real usaban FITS mono sintéticos. Con un Galaxy
lo normal son **JPEG en color** o **DNG** (modo Pro), y ese camino no lo probaba nadie.

- `tools/tomas-movil.py` fabrica fotos como las de un móvil con trípode y sin seguimiento.
  Lleva cielo anaranjado con gradiente (contaminación lumínica), estrellas de colores y
  ruido. El campo **deriva y gira** un poco entre tomas, y los nombres son los de la cámara
  (`20261218_010012.jpg`):
  - 8 JPEG de 12 MP (4000×3000, calidad 92);
  - 6 DNG Bayer RGGB de 14 bits (2000×1500), con píxeles calientes;
  - 3 oscuras DNG.
  - Los DNG los escribe `make-dng.py` con el tamaño de aquí.
- `tools/test-beta-web.sh` monta **el sitio tal como se publica** (`montar-web.sh`) y lo sirve
  como GitHub Pages: en subcarpeta, sin cabeceras, con el service worker.
  - Recorre en vista móvil, con el motor wasm real, los dos proyectos: crear, importar (con
    la revisión del tipo), procesar con la cámara que deduce la página, visor, editar y
    aplicar, exportar (JPG y PNG) y descargar.
  - Después mide los archivos descargados: tamaño, fondo oscuro sin llegar a negro, y
    estrellas que destacan.

| | JPEG (8 × 12 MP) | DNG (6 × 3 MP + 3 oscuras) |
|---|---|---|
| Tipo propuesto | 8 luz («sin pistas: luz por defecto») | 6 luz + 3 oscuras («por el nombre») |
| Cámara deducida | JPEG/TIFF (por el formato) | RAW color (por el formato) |
| Pasos | Preparar → Convertir → Alinear → Apilar → Guardar → Vista previa | + Maestro de oscuras y Calibrar |
| Procesar | **31 s**, 8 de 8 alineadas, 4000×3000 | **7 s**, 6 de 6 alineadas, 2000×1500 |
| Editar y aplicar | 1 s (vista previa a 1024×768) | 1 s |
| Exportar | JPG de 3,7 MB | PNG de 16 bits, 16,2 MB |

Tiempos en este contenedor; en el Galaxy serán otros, y es lo que el usuario tiene que medir.
El resultado se ve bien: las estrellas salen redondas y nítidas pese a la deriva y el giro, y
el DNG revelado en color. El gradiente sigue, porque «Fondo» empieza en «No quitar»; la guía
aconseja «Fondo → Automático».

Hallazgos:

- La página funcionó a la primera.
- Las **miniaturas de DNG** salen de la vista previa JPEG que llevan dentro. Los DNG del móvil
  la tienen; los sintéticos no, y quedan como «sin vista», sin errores. La prueba lo acepta.
- En la prueba: el contador de «Aplicar» sigue de un proyecto a otro, así que hay que
  esperar a que suba desde su valor actual. Si no, el segundo proyecto daba por aplicado lo
  que aún no lo estaba.

Paso nuevo en la CI (`web.yml`), después de la prueba de memoria; tarda poco más de un minuto.

## Datos para un informe

En **Ajustes → Motor**, el botón **«Copiar datos para un informe»** copia al portapapeles un
texto corto. Si no hay permiso para el portapapeles, lo enseña debajo para seleccionarlo a
mano. Lleva:

```
Siril web · informe
Página: b57dbbb
Siril: siril 1.5.0-f33c0b2 for linux (wasm32) · motor: WebAssembly · archivos: opfs
Navegador: Mozilla/5.0 (Linux; Android 14; …) Chrome/…
Pantalla: 412×915 a ×3.5 · idioma: es (navegador: es-ES, es)
RAM: 8 GB · núcleos: 8
Disco del navegador: 506 MB usados de 120000 MB
Ajustes: 8 hilos · 90 % de memoria · resolución completa · 32 bits · límite 2048 MB (automático: 8 GB de RAM)
Vista: #/procesar
Último fallo (procesar, 2026-12-18 01:02:03 UTC): Falló el paso «Alinear por estrellas»: …
  (las últimas 12 líneas de la ayuda y del registro)
```

- `web/app/informe.js`:
  - `anotarFallo(donde, titulo, detalle)` guarda el último fallo. Lo llaman `pintarFallo`
    (procesar, editar, exportar), el aviso de Apilar, el de importar, el motor que se cae o
    no arranca, y los errores de JavaScript sin capturar (`escucharFallos`).
  - `textoInforme()` no usa el DOM.
  - `reunirInforme()` toma la versión de la `meta` `version-web` que pone `montar-web.sh`.
- **Sin datos personales**:
  - ni nombres de proyectos ni de fotos;
  - la vista va sin el identificador del proyecto.
  - Las capturas lo comprueban (no aparecen «Pléyades» ni `M42_`).
- `web/pruebas/informe.prueba.js`: 3 casos, en Node y en Chromium.

## Guía de la beta

`docs/beta-1.md`, para el usuario:

- consejos para hacer las fotos con el S24 Ultra (modo Pro, trípode, 15–30 luces, oscuras);
- una lista de comprobación por partes: arranque e idioma, proyecto e importar, procesar,
  ver, editar y exportar, que no se pierda nada;
- cómo contar un fallo;
- la tabla de incidencias que se cierra en E17.

## Comprobación

- `tools/test-beta-web.sh`: los dos recorridos OK, sin errores en la consola, y archivos
  correctos.
- Capturas:
  - cambian las de Ajustes, por el botón nuevo;
  - el informe se comprueba en las cuatro combinaciones;
  - `--nuevas` y comparar dos veces.
- `test-proyectos` (informe 3 × 2) y `test-pagina-web` en verde.

**Falta (👤)**: la prueba del usuario con sus fotos, siguiendo `docs/beta-1.md`. Lo que
reporte va a la lista de E17.
