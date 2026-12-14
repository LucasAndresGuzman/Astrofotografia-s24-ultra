# E1 · Arquitectura y tema

Plan: «Navegación de la interfaz HTML, tema oscuro y rojo nocturno; capturas automáticas con
Playwright (móvil y escritorio)». Hecho cuando: «Capturas de referencia generadas».

Es el primer bloque de la etapa E hecha antes en la web. Decisión del 2026-12-14: C5, C6 y D
quedan en pausa (ver `docs/plan.md`).

## Navegación (`web/app/vistas.js`)

- **Vistas:** cada vista es un `<div class="vista" data-vista="nombre">` dentro de
  `index.html` y se abre con `#/nombre`.
- **Por qué con hash:**
  - funciona igual en GitHub Pages (subcarpeta), en local y en el WebView de la app;
  - el botón Atrás vuelve a la vista anterior;
  - el estado de cada vista se conserva, porque solo se ocultan.
- **Vistas de los bloques siguientes:** E3 proyectos, E9 visor, E10/E11 edición. Cada una
  añade su `<div>`, su enlace y, si lo necesita, `alAbrir(nombre, fn)`.
- **Dónde va la barra:**
  - en el móvil, abajo y fija (al alcance del pulgar, como en una app de Android);
  - desde 700 px de ancho, en la cabecera.
- **Vistas de hoy:** `apilar` (la página de W10, sin cambios en su lógica) y `ajustes`.
  Ajustes tiene el tema y los datos del motor: versión, tipo, almacenamiento, hilos y memoria
  (`motor.memoria()` de W11).

## Tema (`web/app/tema.js`, `app.css`)

- **Cómo se aplica:** el tema es `data-tema` de `<html>` y se guarda en localStorage.
  - Un script en línea de `<head>` lo aplica antes de pintar, para que no haya destello
    del oscuro al abrir de noche.
  - Se cambia en Ajustes o con el botón de la luna de la cabecera, que siempre está a mano.
- **Rojo nocturno:** solo luz roja pura (G = B = 0) y poca. Los estados se distinguen por
  intensidad, borde y los iconos ✓/✗ en las etapas (✗ es nuevo, sirve en los dos temas).
  - Las imágenes (vista previa) pasan por un filtro SVG `feColorMatrix`: el rojo lleva la
    luminancia y el verde y el azul quedan a cero.
  - Las casillas y botones de opción nativos tienen grises propios. Ahora se dibujan con CSS
    y sus colores salen del tema.
  - Barras de desplazamiento, foco, selección y resaltado al tocar también salen del tema.
  - La barra del sistema de Android sigue al tema (`theme-color`).

## Motor simulado (`web/pruebas/motor-simulado.js`)

Motor falso con la misma API que `web/motor/siril.js`. Se instala como `globalThis.SirilNativo`,
el hueco por el que la app dará el motor nativo, así que la interfaz no sabe que es falso.
- Responde al instante con registros creíbles y genera una vista previa fija (estrellas y
  nebulosa con semilla).
- La prueba lo controla con `SirilSimulado`:
  - `pausarEn(/register/)` deja un comando a medias (progreso al 42 %);
  - `fallarEn(…)` hace fallar un comando.
- Así las capturas salen deterministas, en segundos y sin 30 MB de wasm. Servirá para todos
  los bloques de interfaz de la etapa E.

## Capturas (`tools/capturas-web.sh`)

- **Qué captura:** 2 vistas (móvil 412×915 y escritorio 1280×900) × 2 temas × 6 estados = 24
  PNG a escala 1.
  - Estados: inicio, con fotos, en curso, resultado, error y ajustes.
  - Referencias en `web/pruebas/capturas/` (2 MB).
- **Qué comprueba además:**
  - en modo rojo, ningún píxel con verde o azul por encima de 8/255;
  - en oscuro tiene que haberlos, como control de que la comprobación funciona;
  - la navegación: Ajustes abre su vista y Atrás vuelve a Apilar con su estado;
  - el tema marcado en Ajustes, la luna y que el tema guardado se aplica al recargar;
  - que no hay errores de JavaScript.
- **Comparación con la referencia:** mismo tamaño y como mucho un 0,1 % de píxeles distintos.
  - Contraprueba: con dos referencias cambiadas detecta un 6,24 % de diferencia y un tamaño
    distinto.
  - Dos pasadas seguidas dan 24/24 iguales.
- **Ajustes para que salgan estables:**
  - el reloj se congela (`performance.now`), porque el tiempo del apilado cambiaba la
    captura;
  - la ventana se agranda hasta la altura de la página en vez de usar `fullPage`, que dejaba
    la barra fija a media página.
- **En CI** (`web.yml`): `SIN_COMPARAR=1`, porque las fuentes del runner son otras. Corren
  todas las comprobaciones salvo la comparación y las capturas se suben como artefacto.

## Comprobaciones

- **`tools/capturas-web.sh`:** Capturas OK (24/24 iguales a la referencia, 12/12 solo rojo,
  navegación y tema).
- **Motor wasm real** (sin cambios en su lógica):
  - `tools/test-pagina-web.sh`: W10 OK;
  - `SITIO=1 tools/test-pagina-web.sh`: W12 OK, métricas idénticas a W8.
- **Ajustes con el motor real:** `siril 1.5.0-f33c0b2`, WebAssembly, OPFS, 4 hilos, 64 MB
  reservados de 4096 MB.
