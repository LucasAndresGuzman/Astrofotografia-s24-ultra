# W8 · Referencia en Node (2026-12-13)

**Hecho cuando:** mismas métricas que en Linux, dentro de los límites. ✅

`tools/run-reference-wasm.sh` ejecuta en Node el pipeline de referencia de A4
(`data/reference/pipeline.ssf`: convertir, alinear por estrellas y apilar con rechazo sigma)
sobre 20 tomas sintéticas de 1200×800 en color:

1. escena con `tools/testdata.py escena` (semilla 42, como C4);
2. `generar-tomas` compilado para wasm crea las tomas y la verdad sin ruido;
3. `siril-cli.wasm` ejecuta el pipeline;
4. métricas de `tools/testdata.py metrics` frente a `data/reference/limits.json`;
5. el Siril nativo de Linux procesa las mismas tomas y se comparan las métricas.

## Resultado

| Métrica | Límite | wasm | Linux (mismas tomas) |
|---|---|---|---|
| improvement (ruido toma / apilado) | ≥ 5,0 | 6,38 | 6,38 |
| frames_registered | ≥ 20 | 20 | 20 |
| max_rot_error_deg | ≤ 0,05 | 0,0111 | 0,0111 |
| max_shift_error_px | ≤ 0,5 | 0,206 | 0,206 |
| hot_pixel_max_excess | ≤ 0,15 | 0,0595 | 0,0595 |
| rms_single / rms_stack | — | 0,04007 / 0,00628 | 0,04007 / 0,00628 |

Las métricas coinciden en todas las cifras. Guardadas en `data/reference/metrics-wasm.json`.
(`metrics-linux.json` de A4 es algo distinto, 6,35 de mejora, porque allí las tomas las
generaba `testdata.py generate` en Python; aquí las genera `generar-tomas` en C.)

## generar-tomas en wasm

Las 20 tomas y la verdad salen **idénticas bit a bit** a las del `generar-tomas` nativo
(gcc + glibc): el generador de ruido es entero (splitmix64) y las funciones matemáticas de
musl (Emscripten) dan los mismos resultados en este caso. 3 s en Node.

## ¿Dónde difieren wasm y Linux?

Se comparó cada etapa sobre las mismas tomas:

| Etapa | Resultado |
|---|---|
| `convert` (light_000NN.fit) | idéntico |
| Estrellas, emparejamiento y matrices de alineación (.seq) | idéntico salvo un término de perspectiva de 10⁻⁷ en la 6.ª cifra |
| Toma de referencia alineada (r_light_00001) | idéntica |
| Resto de tomas alineadas (OpenCV `warpPerspective`) | ~2 000–3 000 de 2,88 M valores distintos; 2 987 de 2 990 (toma 2) y 2 219 de 2 219 (toma 10) están **junto al borde vacío** que deja el desplazamiento |
| Apilado | diferencia media 4·10⁻⁵ (el ruido del apilado es 0,006), máx. 0,03 |

Es el mismo efecto que la rotación de W7: OpenCV decide con aritmética de punto fijo qué
píxeles del contorno caen dentro o fuera, y sus rutas SIMD (AVX2 en x86, SIMD128 en wasm)
redondean distinto justo ahí. Como la normalización del apilado (`addscale`) calcula sus
estadísticas sobre la imagen entera, esos píxeles del borde mueven un poquito todo el
resultado. No afecta a ninguna métrica.

## Tiempos y memoria (esta máquina, 4 núcleos)

| | convert | register | stack | Total | Pico de memoria |
|---|---|---|---|---|---|
| wasm (Node, 1 hilo, sin OpenMP) | 0,04 s | 6,55 s | 10,33 s | 17,1 s | 346 MB |
| Linux con `setcpu 1` | — | 2,07 s | 3,71 s | 5,8 s | — |
| Linux con OpenMP (4 hilos) | — | 0,95 s | 0,98 s | 2,2 s | 184 MB |

A igualdad de hilos, wasm es unas **3 veces más lento** que nativo. Para W11:
- Siril se compila todavía **sin `-msimd128`** (solo OpenCV y FFTW lo usan): en x86 el
  compilador vectoriza con AVX, en wasm no vectoriza nada en el código de Siril.
- OpenMP y varios hilos: el código de alineación y apilado de Siril está paralelizado con
  OpenMP; sin él va en un hilo.
- La memoria de wasm crece y no se devuelve: en el navegador, un apilado grande necesita
  `MAXIMUM_MEMORY` alto y vigilar el límite de 4 GB de wasm32 (en el Galaxy, menos).

La vista previa (`build/referencia-wasm/wasm/preview.png`: toma suelta a la izquierda,
apilado a la derecha) se ve igual que la de Linux.
