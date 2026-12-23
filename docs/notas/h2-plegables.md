# H2 · Plegables

Objetivo del plan: postura del dispositivo, con el visor en una mitad y los controles en la otra.
Hecho cuando: capturas simuladas de Z Fold.

Abierto del todo, un plegable es una pantalla más y vale el diseño por ancho de H1. A medio
abrir, el navegador puede decir que la ventana está partida en dos segmentos (*viewport
segments*) y dónde está el pliegue. Con eso, solo CSS, al final de `web/app/app.css`:

| Postura | Cómo la ve el CSS | Diseño |
|---|---|---|
| **Libro** (pliegue vertical) | `horizontal-viewport-segments: 2` | los paneles de H1, uno en cada mitad, en todas las pantallas |
| **Mesa** (pliegue horizontal, apoyado) | `vertical-viewport-segments: 2` | visor y Editar: la imagen arriba, los controles abajo |

- **Libro**: `--mitades` cambia las columnas de H1 por las dos mitades exactas
  (`env(viewport-segment-width …)`), y `--hueco` deja libre la bisagra si tapa algo. También la
  cabecera (título a un lado, navegación al otro) y los diálogos. Exportar usa solo una mitad.
- **Mesa**: en el visor y en Editar se ocultan la cabecera y el pie, y se sale con «‹ Proyecto».
  En Editar, la foto y los botones de deshacer no se mueven; los controles tienen su propio
  desplazamiento. Las demás pantallas se desplazan como siempre y sí cruzan el pliegue. Los
  diálogos salen en la mitad de abajo.
- **Sin pliegue** también cambia algo: apaisado hay paneles desde 780 px (antes 840), para el Fold
  abierto y tumbado; y entre 600 y 839 px, de pie, la imagen del visor llena el alto que queda.
- En la **pantalla exterior** (344 px), «Ajustar» se pisaba con «1:1» en el visor. Arreglado.

Si el navegador no informa del pliegue, estas reglas no se aplican y queda el diseño por ancho.

## Prueba

`tools/capturas-web.sh`, en los tamaños de ventana del escritorio oscuro. El pliegue se simula en
Chromium con `Emulation.setDeviceMetricsOverride` (`displayFeature` y `devicePosture`). Las capturas
de Playwright quitan esa simulación, así que estas se hacen por CDP y el pliegue se pone de nuevo
en cada pantalla.

| Nombre | Ventana | Pliegue |
|---|---|---|
| `fold-cerrado` | 344×882 | no |
| `fold-abierto` / `fold-tumbado` | 690×829 / 829×690 | no |
| `fold-libro` | 690×829 | vertical, en 345 |
| `fold-mesa` | 829×690 | horizontal, en 345 |
| `flip-mesa` | 412×919 | horizontal, en 460 |
| `bisagra-libro` | 820×720 | vertical, en 400, tapa 20 px |

Los tamaños son aproximados: los reales dependen del modelo, del zoom y de las barras del navegador.

Comprobaciones: el navegador ve el pliegue; nada se sale en las 9 pantallas; en libro, ningún
control ni texto cruza el pliegue en ninguna de las 9; en mesa, tampoco en el visor ni en Editar
(sin contar los controles que se desplazan); imagen y controles, cada uno en su mitad; y los
botones del visor, con su texto entero. Son 18 capturas nuevas: 310 en total.

El primer CI falló con razón: con la letra de aquel equipo, más ancha, la cabecera y los botones del
visor se salían en 344 px. Cada teléfono trae su letra, así que ahora se mira dos veces en cada
tamaño que nada se salga ni cruce el pliegue: con la letra del equipo y con una más ancha.

La captura de Editar variaba 1 px de desplazamiento de una vez a otra; ahora se fija la posición.

**Hecho cuando: capturas simuladas de Z Fold.** Cumplido.

## Un fallo encontrado de paso: tomas vacías tras una copia fallida

Si una foto no se podía copiar (sin espacio, por ejemplo), la app borraba el archivo a medio
crear, pero a veces el navegador todavía lo tenía bloqueado y el borrado fallaba sin aviso:
quedaba una toma de 0 bytes en el proyecto. Apareció una vez en las capturas; repitiendo 1600
copias fallidas en Chromium pasó en 197. Ahora se reintenta (`AlmacenOpfs.escribir`): 0 de 1600.
`test-proyectos.sh` lo prueba siempre con un bloqueo simulado.

Ese reintento usa `setTimeout`, y en `capturas-web.mjs` los temporizadores no se disparaban: la hora
fija de Playwright no avanza si `performance.now` ya vale 0. La importación se quedaba en «0 de 3»
en una de cada seis corridas. Era la prueba, no la app; se arregló cambiando el orden (16 de 16 bien).
Además, si las capturas se cortan, ahora muestran qué había en la página y guardan una imagen.

## Pendiente

- 👤 Probarlo en un plegable de verdad, si aparece uno: el Galaxy S24 Ultra no se pliega. No está
  comprobado qué navegadores de esos teléfonos informan del pliegue.
- En la app Android (etapa D, en pausa): comprobar si el WebView informa del pliegue; si no, la app
  tendría que pasárselo a la página (Jetpack WindowManager).
