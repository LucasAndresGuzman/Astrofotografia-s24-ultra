# E8 · Pantalla de procesado

Plan: «Pasos, progreso, registro desplegable y botón cancelar». Hecho cuando: «Captura en
estados: en curso, error y terminado».

## Qué hace

Desde la pantalla del proyecto, el botón **Procesar** abre `#/procesar/<id>`
(`web/app/vista-procesar.js`). El botón está desactivado, con una nota, si hay menos de 2
luces, porque Siril necesita al menos 2 para apilar.

- **Antes de empezar**:
  - muestra las tomas del proyecto y el tamaño total;
  - deduce la cámara y explica por qué:
    - RAW → color (Bayer);
    - JPEG, PNG o TIFF → `rgb` (3 canales ya separados);
    - FITS: `BAYERPAT` → color, `NAXIS3 = 3` → rgb, si no mono;
  - tres botones para cambiar la cámara a mano;
  - el plan de E6 como lista de pasos;
  - los avisos del generador («planas sin bias», etc.);
  - el script `.ssf` completo en un desplegable.
  - La cámara `rgb` es nueva en E6: sin `-cfa`/`-debayer`, pero con `-rgb_equal` al apilar
    (caso 14 de `script-siril.prueba.js`).
- **Procesar**:
  - borra lo de un procesado anterior (`process/`, `masters/`, `resultado.fit`,
    `vista.jpg`);
  - ejecuta los comandos uno a uno con el motor, en la carpeta del proyecto en OPFS
    (`/opfs/proyectos/<id>`);
  - cada paso muestra su estado (pendiente, en curso con rueda, hecho ✓, fallo ✗,
    cancelado –) y cuánto tardó;
  - la barra de progreso dice «Paso i de N: título · lo que dice Siril · NN %»;
  - un reloj cuenta el tiempo total.
- **Registro**: desplegable con las líneas que ejecutó la app y la salida de Siril.
- **Cancelar**: llama a `motor.cancelar()`. El paso en curso queda «cancelado» y los
  siguientes, pendientes.
- **Error**: «Falló el paso «X»: Siril no pudo ejecutar «línea».», con las líneas en rojo del
  registro (o las 6 últimas) y el registro abierto.
- **Terminado**:
  - un paso más, **Vista previa**: `load resultado`, `autostretch`,
    `resample -maxdim=2048` si es más grande (4096 desde E9, para el visor), `savejpg vista 90` y `close`;
  - el JPEG se lee del OPFS;
  - debajo, el tamaño, cuántas luces se alinearon (de «Total: x failed, n registered») y el
    tiempo;
  - botón **Descargar FITS**: el nombre del proyecto sin tildes, porque Chromium cambia por
    «download» los nombres con caracteres no ASCII;
  - `process/` se borra al final. Quedan `masters/`, `resultado.fit` y `vista.jpg`.

## Un solo motor para dos pantallas (`motor-compartido.js`)

La página de apilar (W10) y la de procesado usan el mismo motor wasm.

- `ocupar(trabajo)` / `soltar(trabajo)`: mientras una pantalla trabaja, la otra lo dice
  («El motor está ocupado: …») y no deja empezar.
- `ponerMotor()` dirige `alRegistro` y `alProgreso` al trabajo en curso.
- El procesado sigue si se cambia de pantalla. Al volver se ve en el punto en que va (la
  captura «en curso» se hace así).

## Pruebas

- `tools/capturas-web.sh` (motor simulado), proyecto Pléyades (20/10/15/5):
  - el plan (10 pasos), las tomas y la cámara deducida (mono, «cabecera FITS sin
    BAYERPAT»);
  - cambiar la cámara rehace el script;
  - **error** en el alineado: estados de los pasos, mensaje y las líneas ejecutadas;
  - **en curso**, pausado en `stack`: texto del progreso; la página de apilar espera;
  - **cancelar**;
  - **terminado**: datos, vista previa, líneas ejecutadas y nombre de la descarga.
  - Capturas `procesar-listo`, `-error`, `-en-curso` y `-terminado` en 2 vistas × 2 temas:
    84 capturas (16 nuevas).
  - Las de la pantalla del proyecto cambian por el botón Procesar. Las demás quedan
    idénticas.
  - El motor simulado ahora sigue `cd`, resuelve rutas relativas y cuenta los archivos
    reales del OPFS al convertir.
- **`tools/test-procesado-web.sh` (nuevo, en CI)**: con el **motor wasm real**.
  - Genera un proyecto sintético con `tomas-calibracion.py`: 8 luces con viñeteo, 5 oscuras,
    5 planas y 5 bias.
  - Lo crea e importa por la interfaz y lo procesa en la pantalla nueva.
  - Comprueba:
    - que los 10 pasos terminan;
    - «240×160 px · 8 de 8 luces alineadas»;
    - la vista previa 240×160;
    - el OPFS del proyecto: `resultado.fit`, `vista.jpg`, 3 maestros y sin `process/`;
    - el nombre de la descarga.
  - Mide el FITS descargado: **gradiente 0,0002**, el mismo que con siril-cli en E6. La
    calibración quita el viñeteo también dentro del navegador.
  - Tarda unos 3 s.
- `tools/test-proyectos.sh`: 14 casos de scripts (antes 13).
- W10 y W12 OK, con métricas idénticas a W8.

## Pendiente

- Elegir las opciones de procesado (alineado, método de apilado, mejores tomas…) en la
  pantalla: ahora usa las de por defecto de E6.
- Procesar con la pantalla apagada (E7, después de D).
- Probarlo en el Galaxy con fotos reales (DNG).
