# W12 · Publicación web (2026-12-13) 👤

**Hecho cuando:** la página funciona en tu navegador (Chrome del Galaxy). ✅ El usuario la
probó en el Chrome de su Galaxy S24 Ultra el 2026-12-14 y funcionó.

## Aislamiento en GitHub Pages: service worker

Los hilos de wasm necesitan `crossOriginIsolated`, es decir, las cabeceras COOP y COEP.
GitHub Pages no deja poner cabeceras.
- **El service worker:** `web/sw-aislamiento.js`, en la raíz del sitio, añade a cada
  respuesta del propio origen:
  - `Cross-Origin-Opener-Policy: same-origin`;
  - `Cross-Origin-Embedder-Policy: require-corp`;
  - `Cross-Origin-Resource-Policy: same-origin`.

  Cubre la página, los workers y el motor. Es la técnica de coi-serviceworker, escrita aquí
  desde cero.
- **Redirecciones:** una navegación redirigida (`/app` → `/app/`) se devuelve como
  redirección. Si no, la página se quedaría con la URL vieja y sus rutas relativas fallarían.
- **Registro:** `web/app/aislamiento.js`:
  - si la página no está aislada, registra el service worker, espera a que esté activo y
    recarga una vez;
  - si tras recargar sigue sin aislamiento, se rinde, y el motor explica por qué no arranca;
  - con un servidor que ya envía las cabeceras (`tools/servidor-web.mjs`), o en la app
    (`SirilNativo`), no hace nada.
- **Coste:** la primera visita carga dos veces; en la prueba, el motor está listo en ~0,9 s
  frente a 0,4 s.

## El sitio

`tools/montar-web.sh` → `build/sitio` (17 MB):

```
index.html            → redirige a app/
sw-aislamiento.js
app/                  la interfaz (web/app); en <meta name="version-web"> el commit
motor/                siril.js, motor-worker.js, siril-motor.js y .wasm
ejemplo/              generar-tomas.{js,wasm} y escena.txt
version.json          commit, Siril, fecha
.nojekyll
```

## Tomas de ejemplo en la página

La alineación de Siril necesita estrellas, así que unas fotos cualquiera del móvil no sirven
para probar.
- **El botón:** "Probar con 20 tomas de ejemplo" (`web/app/ejemplo.js`) genera en el propio
  navegador las 20 tomas sintéticas de la referencia (230 MB).
- **Cómo:** `native/runtime/generar-tomas.c` compilado para la web, con la escena de
  `tools/testdata.py` (20 tomas, semilla 42).
- **Mismas tomas que W8:** el generador es determinista, así que son las mismas tomas. El FITS
  resultante tiene que dar las mismas métricas, y la prueba lo comprueba.
- **Tiempo:** 4,7 s en la nube.
- **Versión en el pie:** muestra la versión del sitio ("· web <commit>"), para saber qué
  versión se probó.

## Prueba: el sitio como en GitHub Pages

`SITIO=1 tools/test-pagina-web.sh` monta el sitio y lo sirve bajo `/Astrofotografia-s24-ultra/`
**sin cabeceras** (`servidor-web.mjs --sin-aislamiento`). Luego recorre la página igual que
en W10.

En las dos vistas:
- entra por la raíz (redirige a `app/`);
- el service worker recarga y la página queda **aislada**;
- motor listo en 0,9 s, con "· web <commit>" en el pie.

En cada vista:
- **móvil:** pulsa "Probar con 20 tomas de ejemplo" (4,7 s), apila (16,8 s) y comprueba la
  sesión OPFS y la recarga. El FITS descargado tiene **métricas idénticas a W8**.
- **escritorio:** usa el selector de archivos, cancela, vuelve a apilar (15,8 s) y descarga.
  El FITS tiene métricas idénticas.

Resultado: "W12 OK (sitio como en GitHub Pages)". La prueba normal (`tools/test-pagina-web.sh`,
servidor con cabeceras) sigue dando W10 OK.

## Integración continua: `.github/workflows/web.yml`

En cada push a `main` (y a mano):

1. Instala Emscripten 7.0.5 (`tools/setup-emsdk.sh`).
2. Compila las 23 dependencias wasm32. Usa dos cachés:
   - una para las dependencias, cuya clave cambia con cualquier receta, parche o cross-file;
   - otra para las bibliotecas del sistema de Emscripten.
3. Compila Siril y el motor web.
4. Pasa la referencia en Node (W8).
5. Ejecuta la prueba del sitio en Chromium con Playwright.
6. Monta `build/sitio`.
7. Lo publica en GitHub Pages, **solo si Pages está activado con origen "GitHub Actions"**.
   Si no, el resumen lo dice y el sitio queda como artefacto de la ejecución.

También guarda las capturas y las métricas de la prueba.

## Lo que destapó la CI (compilar desde cero en otra máquina)

1. **lcms2:** la URL de la receta apuntaba a una etiqueta inexistente (`lcms2.2.16`). Aquí no
   se notaba porque el archivo estaba en la caché local. Corregida, y comprobadas todas las
   URL de las recetas (todas responden).
2. **Servidor de cfitsio caído:** heasarc.gsfc.nasa.gov no respondía desde GitHub. Ahora:
   - las fuentes descargadas van a una caché propia, que se guarda aunque falle el trabajo;
   - `curl` tiene un tiempo de conexión corto (30 s);
   - las cachés de dependencias y de Emscripten también se guardan con `restore`/`save`
     separados.
3. **`QuotaExceededError` en OPFS** al alinear: el fallo más interesante.
   - **Contexto:** los contextos de Playwright son de **incógnito**. Ahí OPFS va en memoria,
     con un límite real muy por debajo de la cuota que anuncia `navigator.storage.estimate()`
     (11 GB).
   - **Por qué solo en CI:** el runner de un repositorio privado tiene 2 núcleos y 7 GB de RAM.
     Allí fallaba con unos 460 MB escritos; aquí, con 15 GB, no.
   - **Cómo se encontró:** hizo falta que el motor pasara a la página todo el stderr (antes
     solo el primer argumento) y compilar con aserciones.
   - **Cambio en la prueba:** usa un **perfil persistente**, como el Chrome normal (OPFS en
     disco). `INCOGNITO=1` vuelve al modo anterior.
   - **Bonus:** en disco OPFS es más rápido; la página apila en 9–11 s, frente a 15–18 s.
   - **Cambio en la página:** si falla una escritura en OPFS, sugiere salir del modo incógnito
     o liberar espacio.
4. **Diagnóstico:** al fallar, la prueba guarda `fallo.png` e imprime:
   - el aviso, el progreso y las etapas;
   - la cuota y el uso del almacenamiento;
   - los avisos y errores de la consola;
   - el final del registro de Siril.

   `CHROMIUM=ruta` prueba con otro Chrome. Probado Chrome for Testing 160 (el de CI), bajado de
   storage.googleapis.com.

Resultado de la CI: **verde** en unos 8 min con cachés y ~25 min desde cero.
- W8 OK en Node.
- W12 OK: tomas de ejemplo en 3,0 s, apilado en 10,4 y 9,0 s, métricas idénticas a W8.
- Publicar queda "skipped" hasta que se active Pages.

## Publicación (2026-12-14)

- El repositorio se hizo público y se activó Pages con origen "GitHub Actions".
- La primera ejecución falló por la prueba, no por la web. En un repositorio público los
  runners tienen 4 núcleos, y el apilado terminaba antes de que la prueba pulsara Cancelar
  (esperaba 0,5 s). Ahora cancela en cuanto empieza la alineación.
- La comprobación previa de si Pages estaba activado fallaba en silencio, así que se quitó:
  desde `main` se publica siempre.
- Despliegue correcto: **https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/**.

## Prueba en el Galaxy (2026-12-14) ✅

El usuario abrió https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/ en el
Chrome de su Galaxy S24 Ultra: funcionó. No se anotaron tiempos (queda como dato útil para
la etapa D: comparar con el motor nativo).

## Lista de prueba usada (👤)

- **GitHub Pages:** el repositorio es privado. Pages en un repositorio privado necesita un
  plan de pago de GitHub, o hacer público el repositorio. Desde la sesión no se puede activar.
- **Prueba en el Galaxy** (Chrome normal, no incógnito), en
  `https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/`:
  1. Abrir la página: tras una recarga automática, "Motor listo" (sin aviso de aislamiento).
  2. "Probar con 20 tomas de ejemplo" → Apilar: "20 de 20 fotos alineadas", vista con
     estrellas. Anotar el tiempo.
  3. Descargar el FITS y el PNG.
  4. Opcional: unas cuantas fotos RAW/DNG propias del cielo nocturno (con estrellas).
  5. Informe: tiempo, lo que salga en el pie ("· web <commit>") y, si algo falla, captura y
     el "Registro de Siril".
