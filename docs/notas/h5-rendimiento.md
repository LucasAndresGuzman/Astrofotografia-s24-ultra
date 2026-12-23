# H5 · Rendimiento (2026-12-23)

**Hecho cuando:** tiempos antes y después documentados.
- **H5a, el motor:** ✅ apilar y «Más detalle» van varias veces más rápido en el navegador.
- **H5b, los hilos en el teléfono:** pendiente 👤. Cuántos hilos conviene usar en el Galaxy solo se
  puede medir en el Galaxy.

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

## Lo que se probó y no sirvió

| idea | resultado |
|---|---|
| Números desnormalizados en DA3D | no eran la causa |
| `KMP_BLOCKTIME` 0 o infinito | 0, igual; infinito, mucho peor |
| Darle un reloj a FFTW para que mida sus planes | 7 s de espera la primera vez y `rl` no mejora |
| Más hilos que núcleos (8 en 4 núcleos) | ni ayuda ni estorba apenas |

## Pendiente

- **H5b** 👤: un botón en Ajustes que mida la velocidad con varios números de hilos, usando las tomas
  de ejemplo, y proponga el mejor. El navegador no deja elegir en qué núcleos corre cada hilo; lo
  único que se puede ajustar es cuántos hay. El S24 Ultra tiene 6 núcleos grandes y 2 pequeños:
  quizá 6 hilos vayan mejor que 8.
- `rl` (Richardson-Lucy) apenas mejora con más hilos: se va en repartir FFT muy cortas.
- Fotos grandes: el límite de la prueba fue el disco que Chromium da a una ventana privada (con 6
  JPEG de 12 MP ya se llena), no la memoria.
- `siril-cli` de Linux se cierra con `epf` («buffer overflow detected»). La app no lo usa; sin
  investigar.
- App Android: FFTW podría medir sus planes con `--enable-armv8-cntvct-el0`. Para la etapa D.
