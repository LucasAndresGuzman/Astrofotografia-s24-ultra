# H5 · Rendimiento (2026-12-23)

**Hecho cuando:** tiempos antes y después documentados.
- **H5a, el motor:** ✅ apilar y «Más detalle» van varias veces más rápido en el navegador.
- **H5b, los hilos en el teléfono:** la herramienta para medirlo está hecha (Ajustes → Velocidad).
  Falta la medida en el Galaxy 👤.

## Antes y después

Chromium 158, máquina de la nube con 4 núcleos. Cada medida, en una página recién abierta, como la
primera vez que se usa la app. Tiempos en milisegundos; dos pasadas por caso.

Las 20 tomas de referencia (1200×800, color), por número de hilos:

| orden | 1 hilo, antes | 1 hilo, ahora | 2, antes | 2, ahora | 4, antes | 4, ahora |
|---|---|---|---|---|---|---|
| `register` | 3064 / 2778 | 2774 / 2771 | 1871 / 1870 | 1980 / 2007 | 1621 / 1459 | 1454 / 1388 |
| **`stack`** | 7556 / 6868 | 5876 / 5074 | 5931 / 6770 | 2942 / 3244 | 8889 / 5639 | **1837 / 1680** |
| `denoise` (Media) | 3513 / 4197 | 3016 / 4344 | 1970 / 2044 | 1941 / 2206 | 1436 / 1741 | 1317 / 1295 |
| `rl`, 10 vueltas | 5035 / 4846 | 5222 / 5197 | 4353 / 4379 | 4165 / 4080 | 4115 / 4013 | 3485 / 3227 |

Otras medidas con 4 hilos:

| caso | antes | ahora |
|---|---|---|
| «Más detalle» (`denoise -da3d`), referencia | 79,5 / 70,0 s | 15,2 / 15,6 s |
| Apilar 4 JPEG de 12 MP | 19,3 s | 7,1 / 7,0 s |
| `register` de esos 4 JPEG | 5,5 / 5,7 s | 5,6 / 5,6 s |

En la foto de 12 MP, `subsky`, `autostretch`, `ght`, `satu` y `savejpg` tardan lo mismo que antes.

Antes, apilar casi no mejoraba con más hilos (ya se vio en W11). Ahora, de 1 a 4 hilos, va 3 veces
más rápido.

## Qué pasaba

**V8 no cambia de código a mitad de una función.** Chrome compila el wasm dos veces: primero un
código rápido de preparar y lento de ejecutar (Liftoff) y luego, en segundo plano, el optimizado
(TurboFan). El optimizado solo entra la próxima vez que se *llama* a la función. El apilado y DA3D
eran una sola llamada con un bucle muy largo, así que corrían enteros con el código lento.
Comprobado en Node con `--no-liftoff`: sin el código lento, la diferencia desaparece.

- **Parche 0021:** el cuerpo de esos dos bucles pasa a una función aparte (una línea de la foto en
  el apilado, un parche en DA3D). Son miles de llamadas y el código bueno entra enseguida.
- **`tools/build-siril-wasm.sh`:** con `noinline` no basta. `wasm-opt` vuelve a meter en su sitio
  las funciones que se llaman desde un solo lugar; se le quita ese permiso con
  `--one-caller-inline-max-function-size=0`.

**FFTW y OpenMP tenían cada uno sus hilos.** Siril declaraba la función que los une, pero nunca la
llamaba.
- **Parche 0020:** la llama, en las dos interfaces y en el puente web.

El resultado apilado es idéntico, bit a bit, al de antes. Y sigue siendo igual que siril-cli:
`run-reference-wasm.sh` y las pruebas de ruido, nitidez, Editar, Apilar, consola, historial y beta.

## Dos fallos encontrados al probar

- **El motor se bloqueaba tras cancelar «Más detalle»** (fallo de la primera versión del parche
  0020; no llegó a publicarse). DA3D pide FFT desde cada uno de sus hilos, y cada una pedía otros
  tantos. Ahora, dentro de una región paralela, la FFT va en su propio hilo. 8 cancelaciones
  seguidas, en dos momentos distintos, sin bloqueo.
- **Editar repetía lo que acababas de cancelar** (ya estaba publicado). Soltaba el motor antes de
  quitar el ajuste, y al verlo libre volvía a pedir el mismo cálculo. Con DA3D eran 28 s de espera
  después de tocar Cancelar. `test-ruido-web.mjs` comprueba ahora que se pide una sola vez.

El texto de la casilla pasa de «unas 20 veces más lento» a «5 a 10 veces»: casi 12 la primera vez, 6 en
la vista previa y 5 con el motor ya en marcha.

## H5b: Ajustes → Velocidad (2026-12-26)

El navegador no deja elegir en qué núcleo corre cada hilo; lo único que se puede ajustar es cuántos
hay. El S24 Ultra tiene 6 núcleos grandes y 2 pequeños, y un bucle repartido entre todos espera al
hilo que cayó en un núcleo pequeño: puede que 6 hilos vayan mejor que 8. Solo se sabe midiendo ahí.

La tarjeta alinea y apila 10 de las tomas de ejemplo (1200×800, color), con el script de siempre:
- **Qué prueba:** con 8 núcleos, 8, 7, 6, 4 y 2 hilos.
- **Orden:** una vuelta de calentamiento que no cuenta; después, de más a menos hilos y de menos a
  más. El teléfono se calienta y va frenando; así el freno se reparte entre todos.
- **De cero cada vez:** borra `process/`, porque Siril guarda ahí las estrellas ya detectadas.
- **Recomendación:** el más rápido. Si otro con menos hilos queda a menos del 5 %, ese: tarda igual
  y trabaja menos.
- **«Usar N hilos»** cambia el ajuste. No se cambia nada solo.
- Pide que la pantalla siga encendida. Si aun así la página se oculta, para y lo dice: Android
  frena lo que está en segundo plano y la medida no valdría.

En la máquina de la nube (4 núcleos), dos medidas seguidas, en segundos:

| hilos | primera | segunda |
|---|---|---|
| 4 | 1,67 | 1,58 |
| 3 | 1,75 | 1,82 |
| 2 | 2,15 | 1,98 |
| 1 | 3,78 | 3,29 |

La primera recomendó 3 hilos y la segunda, 4: entre los dos casi no hay diferencia y el margen del
5 % cae a un lado o al otro. Con diferencias así da igual cuál se elija.

Límites: las tomas son pequeñas; con fotos de 12 MP o más pesa más la memoria y el número ideal
podría ser otro. Solo mide alinear y apilar, no Editar.

`test-velocidad-web.sh` lo prueba con el motor real en el sitio publicable; está en CI.

## Lo que se probó y no sirvió

| idea | resultado |
|---|---|
| Números desnormalizados en DA3D | no eran la causa |
| `KMP_BLOCKTIME` 0 o infinito | 0, igual; infinito, mucho peor |
| Darle un reloj a FFTW para que mida sus planes | 7 s de espera la primera vez y `rl` no mejora |
| Más hilos que núcleos (8 en 4 núcleos) | ni ayuda ni estorba apenas |

## Pendiente

- **Primer dato del Galaxy** (27-12-2026, capturas del registro; web `ba50645`, Siril `f33c0b2`): las 20 tomas
  de ejemplo, en 5,2 s con 8 hilos: convertir 0,6 s, alinear 1,75 s y apilar 1,46 s; el resto es guardar y la
  vista. 20 de 20 alineadas.
- **Medido en el Galaxy S24 Ultra** (1-1-2027, cargando, captura de Ajustes → Velocidad): 8 hilos 2,3 s;
  7, 1,9 s; **6, 1,9 s (el mejor)**; 4, 2,2 s; 2, 2,7 s. Con 6 hilos tarda un 17 % menos que con todos. Es
  una sola medida: la app ofrece «Usar 6 hilos», y por defecto siguen siendo todos.
- Editar usa los hilos que tenga el motor: todos al abrir la página, o los del último procesado.
  Si en el Galaxy la diferencia es clara, aplicar el ajuste también ahí.
- `rl` (Richardson-Lucy) apenas mejora con más hilos: se va en repartir FFT muy cortas.
- Fotos grandes: el límite de la prueba fue el disco que Chromium da a una ventana privada (con 6
  JPEG de 12 MP ya se llena), no la memoria.
- `siril-cli` de Linux se cierra con `epf` («buffer overflow detected»). La app no lo usa. Con el
  Siril del 25-12-2026 ya no pasa (visto en I5): se irá al actualizar.
- App Android: FFTW podría medir sus planes con `--enable-armv8-cntvct-el0`. Para la etapa D.
