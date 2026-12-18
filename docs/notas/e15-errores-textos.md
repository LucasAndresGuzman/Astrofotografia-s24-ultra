# E15 · Errores, vacíos y textos

Plan: «Estados vacíos, mensajes de error útiles; español e inglés».
Hecho cuando: «Capturas de todos los estados».

El bloque va en dos partes: **E15a** (errores y estados vacíos, commit `5d552f7`) y **E15b**
(inglés).

## E15a · Errores útiles

### Qué pasó y qué hacer

Siril escribe sus fallos en el registro en inglés técnico («Not enough star pairs (3): Image
12 skipped», «No space left!»). El navegador da los suyos («QuotaExceededError»). Antes, la
página enseñaba ese mensaje y las últimas líneas del registro, sin más.

`web/app/errores.js` (sin DOM) reconoce las causas habituales y dice **qué pasó** y **qué
hacer**. La primera causa que encaja gana, por eso el orden importa:

| causa | señales (en el mensaje o en el registro) | qué hacer |
|---|---|---|
| disco | `QuotaExceededError`, «Not enough free disk space», «No space left» | borrar proyectos, «Borrar los intermedios», mitad de resolución o 16 bits; nada de incógnito |
| memoria | «not enough memory», «out of memory», «Cannot allocate memory», «Array buffer allocation failed» | bajar el límite de memoria, mitad de resolución o 16 bits, cerrar pestañas |
| motor | `RuntimeError` de wasm, `Aborted(`, «memory access out of bounds», «el motor se detuvo» | recargar; si se repite, mitad de resolución o menos memoria |
| pocas-tomas | «Need at least 2 frames», «At least 2 images» | hacen falta 2 luces que se puedan usar |
| estrellas | «Not enough star pairs», «Could not find an image that aligns», «No image was registered» | estrellas nítidas, quitar las movidas, resolución completa |
| tamaños | «not the same size», «different sizes», «incompatible» | misma cámara, misma resolución y orientación |
| formato | «not found or not supported», «Cannot open FITS file», «Error opening image» | FITS, DNG u otro RAW, TIFF, PNG o JPEG |

Además, con el motor en OPFS, **no poder escribir un archivo** («Error writing file»,
«Can't save») se toma como falta de espacio. Fuera de OPFS no, porque ahí la causa puede
ser otra.

- `explicarFallo({mensaje, registro, almacenamiento})` → `{causa, que, hacer}` o `null`.
- `ayudaFallo(f)` → «qué pasó. qué hacer.» o `''`.
- `pintarFallo(prefijo, fallo, {almacenamiento})` rellena los avisos de error de procesar,
  editar y exportar. Son tres partes:
  - el título;
  - la ayuda (`<p id="…-error-ayuda">`, oculta si no hay);
  - el detalle de Siril.

Si no se reconoce la causa, se ve lo de antes: el mensaje y el registro.

`web/pruebas/errores.prueba.js` prueba cada causa con frases reales de Siril y del
navegador. También prueba el orden (sin memoria, Siril tampoco encuentra estrellas) y que
lo desconocido da `null`.

### Fallos que aparecieron al provocar los estados

- **Motor caído.** Si el wasm abortaba (`onAbort`), las operaciones pendientes no
  terminaban nunca y el chip seguía en «Motor listo».
  - Ahora el worker rechaza todo lo pendiente con «el motor se detuvo (…)» y avisa con el
    evento `caido`.
  - `siril.js` lo pasa a `motor.alCaido`, y `worker.onerror` también.
  - La página pone el chip en «Motor detenido». Ese estado ya no se pierde cuando otra
    vista repinta los botones.
- **Importar sin espacio.** Una toma nueva que fallaba al escribirse se quedaba en OPFS con
  0 bytes. Ahora `AlmacenOpfs.escribir` la borra si era nueva.
  - El aviso de la vista se borraba al repintar el proyecto: ahora se pone después.
- **Proyecto con 0 luces → «Proyecto no encontrado»** en procesar. `deducirCamara` leía la
  primera luz fuera del `catch`.
- **Editar sin resultado** seguía enseñando las tarjetas de edición: se ocultan
  (`data-sin-resultado`).
- El aviso de exportar enseñaba la sangría del HTML (`white-space: pre-wrap` en todo el
  aviso): ahora solo el `<pre>` la conserva.
- El pie empezaba por «·» cuando no había versión.

### Estados nuevos en las capturas

`tools/capturas-web.mjs` (`flujoEstados`) provoca cada uno con el motor simulado y lo
fotografía en las cuatro combinaciones:

| captura | cómo se provoca |
|---|---|
| `proyecto-no-existe` | `#/proyecto/no-existe` |
| `procesar-sin-luces` | proyecto «Sin tomas» → procesar |
| `editar-sin-resultado`, `exportar-sin-resultado` | el mismo proyecto, sin resultado |
| `importar-sin-espacio` | `FileSystemWritableFileStream.write` rechaza con `QuotaExceededError`; se comprueba que no quedan tomas vacías |
| `editar-error` | `SirilSimulado.fallarEn(/^(autostretch\|…)/, ['subsky: not enough memory …'])` |
| `exportar-error` | `fallarEn(/^savejpg/, ['savejpg: Error writing file exportar.jpg'])` → «no queda espacio» |
| `motor-detenido` | `SirilSimulado.caer('RuntimeError: unreachable')` |
| `motor-no-arranca` | `sessionStorage['simulado-no-arranca']` hace fallar `crear()` |
| `proyectos-sin-disco` | `sessionStorage['simulado-sin-opfs']`: sin OPFS (como en incógnito en algunos navegadores) |

`procesar-error` y `apilar-error` cambian: ahora llevan la ayuda.

El motor simulado gana tres cosas:

- `fallarEn(re, lineas)`, para dar las líneas rojas del registro;
- `caer(razon)`;
- las dos marcas de `sessionStorage`.

**Comprobación de E15a**:

- `tools/capturas-web.sh --nuevas`, y luego comparar dos veces: 168 capturas OK.
  - 45 capturas que solo tenían ruido de antialias se devolvieron a la referencia anterior.
  - Cambian de verdad 8: los `procesar-error` y `apilar-error` de las cuatro combinaciones.
- Siguen en verde, con el motor real:
  - `test-proyectos` (errores: 7 × 2);
  - `test-procesado-web`, `test-edicion-web`, `test-exportar-web`, `test-ajustes-web`;
  - `test-pagina-web`.

## E15b · Español e inglés

### Cómo funciona

Al estilo de gettext: **la clave es el propio texto en español**.

- `web/app/idioma.js`:
  - `t('Texto con {variable}', { variable })` devuelve el texto en el idioma actual, con las
    variables puestas.
  - `tn(n, '1 foto', '{n} fotos')` elige singular o plural.
  - Una misma palabra con dos sentidos lleva contexto tras «|»: `t('luz|una')` es «light»,
    `t('luz')` es «lights». En español el contexto no se ve.
  - `traducirDom()` traduce el HTML ya escrito al arrancar. Mira los nodos de texto y los
    atributos `title`, `aria-label`, `placeholder` y `alt`, con los espacios normalizados.
  - Respeta `translate="no"`, que llevan lo que escribe el usuario: nombres de proyectos y
    de archivos, y la versión.
  - Pone `<html lang>`.
- `web/app/textos-en.js`: el diccionario español → inglés, unas 420 entradas, por secciones.
  - Inglés británico (*colour*, fechas `en-GB`).
  - Los números y fechas siguen el idioma (`locale()`): «14 Dec 2026, 21:30».
- Con el idioma en español, `t()` no busca nada: devuelve la clave.
- Lo que no está en el diccionario sale en español. Así un texto olvidado nunca rompe
  nada, y la prueba lo detecta.

### Qué idioma

El idioma se fija **al cargar `idioma.js`**, antes que los módulos que lo importan. Algunos
preparan textos al cargarse (los nombres de los tipos, los parámetros de edición, los
formatos).

- **Automático** (por defecto): español si el navegador prefiere español
  (`navigator.languages`); si no, inglés.
- En **Ajustes → Idioma**: Automático, Español o English, guardado en `localStorage`
  (`siril-idioma`). Cambiarlo **recarga la página**, la forma sencilla de que todo salga en el
  idioma nuevo.
- En Node (las pruebas unitarias) se queda en español: Node también tiene
  `navigator.languages`.

Las pruebas con navegador que miran textos en español usan `locale: 'es-ES'`:
`test-proyectos`, `test-procesado-web`, `test-edicion-web`, `test-exportar-web`,
`test-ajustes-web`, `test-memoria-web` y `test-pagina-web`. Las capturas ya lo usaban.

Los mensajes que leen las personas pasan por `t()`. Lo que no se traduce:

- los mensajes para quien programa (validaciones de `edicion.js`, `exportar.js`,
  `almacen.js`);
- el registro de Siril (ya está en inglés);
- las señales de `errores.js`, que reconocen las frases de Siril y del navegador. Se añadió
  la frase inglesa de «pocas tomas».

### Fallos que aparecieron

- `{tamaño}` no se sustituía: en JavaScript `\w` no reconoce la «ñ». Ahora
  `/\{([\p{L}\d_]+)\}/u`.
- La lista de proyectos decía «40 light» (el nombre del tipo en minúsculas) en vez de
  «40 lights».
- `proyectos.js` tenía `singular: 'bias (una)'`, que en español habría salido tal cual. Ahora
  es `'bias|una'`.

### La prueba de textos

`web/pruebas/textos.prueba.js` (en `tools/test-proyectos.sh`, Node y Chromium, 8 casos):

- **cada `t()`/`tn()` del código tiene traducción**: lee los módulos y saca las claves
  literales;
  - `'a' + 'b'` cuenta como una clave;
  - en `t(x ? 'a' : 'b')` cuentan las dos;
  - no cuentan los literales que solo se comparan (`modo === 'crear'`);
  - en Node comprueba además que la lista de módulos con textos está completa;
- **cada texto del HTML tiene traducción**, salvo los que son iguales en los dos idiomas
  (Siril, RGB, JPG…) y las cifras con unidad;
- **no sobran traducciones**: cada entrada del diccionario se usa en algún sitio;
- **las mismas `{variables}`** en los dos idiomas, y ninguna traducción vacía o igual al
  español;
- el comportamiento de `t()`, `tn()`, el contexto «|», las variables con «ñ» y
  `traducirDom()`.

### Capturas en inglés

`flujoIngles` en `tools/capturas-web.mjs`, en la combinación móvil-oscuro, antes de
`flujoEstados` (el estado «motor detenido» deja Pléyades sin resultado). Con los proyectos
de los flujos anteriores:

1. Elige **English** en Ajustes. La página se recarga en inglés: `lang="en"`, «Projects ·
   Stack · Settings».
2. Recorre y fotografía 10 pantallas:
   - Ajustes, proyectos, proyecto, procesar, visor, editar y exportar;
   - procesar sin luces;
   - error al editar (con la ayuda en inglés);
   - apilar.
3. En cada una comprueba que **no queda español**:
   - ningún texto ni atributo que esté en el diccionario sin traducir (salvo los que también
     son ingleses, como «bias»);
   - ninguna palabra suelta en español a la vista («de», «las», «tomas», «proyecto»…), que
     delataría un texto compuesto que se escapó del diccionario.
4. Vuelve a **Automático**: con el navegador en español, la página vuelve a español.

**Hecho cuando** (E15):

- Capturas de todos los estados:
  - los 10 estados de E15a en las cuatro combinaciones;
  - 10 pantallas en inglés.
- `tools/capturas-web.sh --nuevas`, y luego comparar dos veces: **178 capturas OK**.
  - Cambian las de Ajustes (tarjeta Idioma).
  - Cambian las de `apilar-error`, porque el mensaje usa ahora comillas «» como el resto de la
    interfaz.
  - 44 capturas que solo tenían ruido de antialias se devolvieron a la referencia anterior.
- Siguen en verde: `test-proyectos` (textos 8 × 2), `test-procesado-web`, `test-edicion-web`,
  `test-exportar-web`, `test-ajustes-web` y `test-pagina-web`.

**Falta (👤)**: probar en el Galaxy con Chrome en inglés y en español, y elegir el idioma en
Ajustes.
