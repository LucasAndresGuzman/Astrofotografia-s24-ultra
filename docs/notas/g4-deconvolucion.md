# G4 · Deconvolución

Objetivo del plan: PSF y deconvolución en segundo plano. Hecho cuando: prueba con la imagen
de referencia.

## Qué hace

La deconvolución deshace en parte el desenfoque: turbulencia, enfoque, temblor. Siril
necesita la forma de una estrella (la PSF) y luego la quita de la imagen. Se hace sobre la
imagen lineal, antes de estirar. Son dos comandos:

1. **La PSF** (`makepsf`):
   - `stars -sym`: medida en las estrellas de la foto. Es lo normal: Siril busca estrellas
     brillantes que no estén saturadas (80 en la referencia).
   - `manual -gaussian -fwhm=F`: una gaussiana del ancho que se diga.
   - Hay más formas (`blind`, Moffat, disco, Airy) que la app no usa.
2. **La deconvolución**:
   - `rl`: Richardson-Lucy.
   - `sb`: Split Bregman.
   - `wiener`: Wiener.

Detalles que importan para la app:
- **Richardson-Lucy, multiplicativo (`-mul`).** El de descenso de gradiente, el de Siril por
  defecto, casi no cambia nada en 10 iteraciones: FWHM de 3,616 a 3,618 px. Con 100
  iteraciones, 3,59 px. El multiplicativo baja a 2,59 px en 10 iteraciones.
- **La PSF se queda en el motor** entre comandos. Si `makepsf stars` no encuentra estrellas, el
  script sigue, y `rl` haría una estimación a ciegas o usaría una PSF vieja. La app tiene que
  hacer la PSF justo antes y leer que salió (`leerPsf`).
- **Siril no recorta el resultado.** Los picos de las estrellas pasan de 1 (hasta 2,5 con RL,
  4,7 con SB). SB y Wiener dejan algo de «ringing» negativo junto a las estrellas saturadas:
  0,2 % y 0,7 % de los píxeles. Con siril-cli pasa exactamente lo mismo.
- **`-alpha=` se guarda como 1/α**: cuanto más bajo, más regularización. Valores por defecto:
  3000 para RL y SB, 500 para Wiener.
- **Profundidad.** Con `core.force_16bit` activado, la deconvolución deja la imagen en 16
  bits. Las pruebas empiezan con `set32bits` para no depender de lo que haya guardado Siril.

## G4a: el motor wasm, igual que siril-cli

`web/app/deconvolucion.js`, sin DOM:
- `comandosPsf()` y `comandosDeconvolucion()`, con los rangos de Siril;
- `leerPsf()`: estrellas usadas, o el fallo («No suitable stars detectable in this image»);
- `leerAplicada()`: método e iteraciones, y si Richardson-Lucy paró antes por el criterio
  de parada;
- `leerFwhm()`: la FWHM media de `findstar`.

2 pruebas unitarias × 2 (Node y Chromium), con registros de verdad de Siril.

Prueba `tools/test-deconvolucion-web.sh` (también en CI). Usa la imagen de referencia de A4:
`result.fit`, 20 tomas sintéticas apiladas, 1200 × 800 en color, estrellas de σ 1,1–1,8 px.
El motor wasm corre cada caso; siril-cli corre los mismos comandos; se comparan.

| Caso | Comandos | Tiempo (wasm) | FWHM (3,62 px antes) | wasm frente a siril-cli |
|---|---|---|---|---|
| rl | `makepsf stars -sym` → `rl -mul -iters=10` | 3,8 s | 2,59 px (−28 %) | máx. 5e-6 |
| rl-tv | … → `rl -mul -iters=30 -tv -alpha=3000` | 9,3 s | 2,22 px (−39 %) | máx. 2e-5 |
| sb | … → `sb -iters=1 -alpha=3000` | 2,0 s | 2,09 px (−42 %) | máx. 2e-6 |
| wiener | … → `wiener -alpha=500` | 0,9 s | 2,04 px (−44 %) | máx. 1e-6 |
| gauss | `makepsf manual -gaussian -fwhm=3.5` → `rl -mul -iters=10` | 3,5 s | 2,59 px (−28 %) | máx. 4e-6 |

- La FWHM medida por Siril es la misma en los dos, a la milésima.
- La luz total por canal se conserva: 1,0000 con RL y SB, 0,998 con Wiener.
- Las diferencias de píxel son de redondeo de la FFT (FFTW planifica distinto en cada uno).
- Contraprueba: RL y Wiener se distinguen (diferencia máxima 1,0).

**En segundo plano.** El motor ya corre en su propio hilo, así que la página no se bloquea:
- el progreso de Siril llega a la página mientras trabaja (24 avisos en RL con 10
  iteraciones, 64 con 30);
- **cancelar** a mitad (200 iteraciones, más de un minuto) para en 0,7 s. La imagen queda
  como estaba (diferencia 0) y la siguiente deconvolución funciona normal. Ojo: aun
  cancelada, Siril escribe «Deconvolution succeeded» y el estado es `ok`. La app tiene que
  recordar que canceló.

Tiempos para el móvil: una foto de 12 MP tiene 12,5 veces los píxeles de la referencia. Con
RL y 10 iteraciones serían unos 50 s en este ordenador; con Wiener, unos 11 s. Por eso la
interfaz (G4b) tiene que dejar seguir con otra cosa mientras trabaja, enseñar el progreso y
dejar cancelar.

## G4b: la tarjeta «Nitidez» en Editar

Una tarjeta nueva entre Fondo y Estirado, porque la deconvolución va sobre la imagen lineal:
- **Método**: No / Richardson-Lucy / Wiener. Split Bregman no se ofrece: con estas fotos da
  casi lo mismo que Wiener y tarda más.
- **Forma de las estrellas (PSF)**: «De las estrellas» (`makepsf stars -sym`) o «Gaussiana»,
  con su FWHM en píxeles (1–10). La FWHM solo se ve con la gaussiana.
- Richardson-Lucy: **iteraciones** (1–50, 10 por defecto) y «Suavizar el ruido»
  (regularización TV, `-tv -alpha=3000`).
- Wiener: **detalle** (50–5000, escala logarítmica, 500 por defecto). Es el `-alpha=` de Siril.

`edicion.js` añade el paso `nitidez` a `PASOS`, marcado `base: true`. `comandosNitidez()` da
los comandos y el resumen dice método, iteraciones y PSF.

**Vista previa.** Como el color fotométrico (G3b), la nitidez se hace una sola vez al preparar
la copia reducida:

`load resultado` → `pcc` → `resample -maxdim=1024` → `makepsf` → `rl`/`wiener` → `save edicion-base`

Los deslizadores de estirado, color y curvas siguen siendo instantáneos. Cambiar la nitidez
rehace la copia; los deslizadores de la nitidez la rehacen al soltar. En la copia, la FWHM de
la gaussiana va a escala: 3 px en la foto entera son 2,56 px en la copia de una de 1200 px.

**En segundo plano**:
- mientras Siril afina, la tarjeta dice «Afinando las estrellas…»;
- una barra enseña el progreso que manda Siril, con «Cancelar»;
- el resto de la pantalla sigue respondiendo.

Al cancelar:
- **la vista previa**: la nitidez vuelve a «No» y se avisa «Nitidez cancelada.»;
- **«Aplicar»**: el resultado editado no cambia y se avisa.

Siril dice «succeeded» aunque se cancele, así que la app recuerda que canceló. Comprueba entre
comando y comando y no sigue.

Si `makepsf` no encuentra estrellas, la tarjeta lo dice («no se pudo medir la forma de las
estrellas») y sugiere la gaussiana. No deja que `rl` adivine la PSF.

**Arreglado de paso:**
- «Aplicar» decía «Aplicado» aunque el motor estuviera ocupado con la vista previa. Ahora
  avisa que se vuelva a pulsar cuando termine.
- La barra de progreso podía quedarse encendida: la vista previa siguiente empezaba antes de
  que terminara la anterior. Ahora cada trabajo solo borra su propio progreso.

**Prueba con el motor real** (G4b en `tools/test-deconvolucion-web.sh`, también en CI): un
proyecto con la imagen de referencia como resultado. Desde la pantalla:

| Paso | Resultado |
|---|---|
| Richardson-Lucy en la vista previa | PSF de 83 estrellas, 2,6 s en la copia |
| Barra de progreso | se ve mientras afina y se esconde al terminar |
| «Aplicar» (resultado entero) | 6,8 s. `editado.fit` igual que siril-cli con `makepsf stars -sym` → `rl -mul -iters=10` → `autostretch`: diferencia máxima 2,5e-6 |
| 50 iteraciones y cancelar «Aplicar» | para en 1 s; `editado.fit` no cambia |
| Cancelar la vista previa | la nitidez vuelve a «No» |

Capturas: `*-editar-nitidez` en los 4 modos (con el motor simulado, que escribe lo mismo que
`makepsf` y `rl`). Las demás capturas de Editar crecen por la tarjeta nueva. En el móvil
«Richardson-Lucy» cabe en una línea, porque el botón del medio es más ancho.

**G4 completo.** Hecho cuando: prueba con la imagen de referencia. Cumplido: la deconvolución
del motor wasm es igual que la de siril-cli, sola (G4a) y desde Editar (G4b).
