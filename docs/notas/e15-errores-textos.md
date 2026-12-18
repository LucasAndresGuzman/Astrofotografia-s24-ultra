# E15 · Errores, vacíos y textos

Plan: «Estados vacíos, mensajes de error útiles; español e inglés».
Hecho cuando: «Capturas de todos los estados».

El bloque va en dos partes: **E15a** (errores y estados vacíos) y **E15b** (inglés).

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

**Falta (E15b)**: la interfaz en inglés.
