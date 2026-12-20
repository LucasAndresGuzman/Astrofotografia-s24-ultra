# G5 · Reducción de ruido

Objetivo del plan: el comando de reducción de ruido de Siril, con preajustes. Hecho cuando:
prueba con la imagen de referencia (como G4).

## Qué hace

Siril reduce el ruido con **NL-Bayes** (Lebrun, Buades y Morel, IPOL 2013):
- mide solo el nivel de ruido del fondo;
- para cada trocito de la imagen busca otros parecidos y los promedia.

No hay que darle ningún nivel de ruido: se parametriza solo. Es un solo comando:

```
denoise [-mod=m] [-da3d] [-nocosmetic] [-vst] [-sos=n [-rho=r]] [-indep]
```

- **`-mod=m`** (0 < m ≤ 1) mezcla con el original: salida = m · limpia + (1 − m) · original.
  Es lo que distingue los preajustes.
- **`-da3d`**: una segunda pasada (DA3D) guiada por la primera. Conserva más detalle y baja
  más el ruido, pero es mucho más lenta.
- Por defecto hace antes una **corrección cosmética** (píxeles calientes y fríos sueltos).
  `-nocosmetic` la quita; la app la deja.
- `-vst` (transformada de Anscombe) es para tomas sueltas con muy poca luz. En apilados da casi
  lo mismo (8,5e-4 frente a 8,8e-4) y no se combina con DA3D. `-sos` (9 s en lugar de 3) e
  `-indep` (el doble de tiempo) tampoco mejoran con la referencia. La app no los usa.

Detalles que importan para la app:
- **El ruido que escribe Siril** («NL-Bayes output: measured background noise level») se mide
  antes de mezclar con `-mod`. Para comparar preajustes hay que medir con `bgnoise`.
- **Los hilos cambian el resultado.** NL-Bayes y DA3D parten la imagen en tantos trozos como
  hilos (`com.max_thread`). Para comparar con siril-cli, los dos con `setcpu 4`.
- **Recorta a [0, 1]**: los picos que la deconvolución deja por encima de 1 quedan en 1.
- **Cancelar**: a diferencia de la deconvolución, Siril dice «NL-Bayes Denoising failed» y el
  estado es `error`. La app tiene que distinguirlo de un fallo de verdad (recordar que canceló).

## Preajustes

| Preajuste | Comando | Ruido del fondo que queda |
|---|---|---|
| Suave | `denoise -mod=0.5` | ×0,57 |
| Media | `denoise -mod=0.8` | ×0,31 |
| Fuerte | `denoise` | ×0,15 |
| + Más detalle | `… -da3d` | Media: ×0,26 |

## G5a: el motor wasm, igual que siril-cli

`web/app/ruido.js`, sin DOM:
- `NIVELES` y `comandosRuido()`: los preajustes;
- `leerRuido()`: el ruido antes y después de NL-Bayes, la mezcla, si hizo la corrección
  cosmética y DA3D; o el fallo;
- `leerBgnoise()`: el ruido del fondo por canal.

2 pruebas unitarias × 2 (Node y Chromium), con registros de verdad de Siril.

Prueba `tools/test-ruido-web.sh` (también en CI), con la imagen de referencia de A4 (1200 × 800
en color, 20 tomas apiladas). El motor wasm y siril-cli corren cada preajuste, con 4 hilos:

| Caso | Tiempo (wasm) | Ruido del fondo (5,78e-3 antes) | FWHM (3,62 px antes) | wasm frente a siril-cli |
|---|---|---|---|---|
| suave | 1,4 s | 3,29e-3 (×0,57) | 3,63 px | máx. 4e-9 |
| media | 1,3 s | 1,81e-3 (×0,31) | 3,72 px | máx. 8e-9 |
| fuerte | 1,4 s | 8,82e-4 (×0,15) | 3,76 px | máx. 1e-8 |
| detalle (media + DA3D) | 26,8 s | 1,52e-3 (×0,26) | 3,72 px | máx. 5e-8 |

- El ruido medido con `bgnoise` es el mismo en los dos, a la cuarta cifra.
- La luz por canal se conserva (1,0000 ± 0,0001) y no salen valores fuera de [0, 1].
- Las estrellas casi no se ensanchan: como mucho un 4 %, con Fuerte.
- Contraprueba: Suave y Fuerte se distinguen.

**En segundo plano:**
- el progreso llega a la página (65 avisos con NL-Bayes, 96 con DA3D);
- **cancelar** en plena pasada DA3D para en 0,04 s;
- la imagen queda como estaba (diferencia 0) y la siguiente reducción da lo mismo que la
  primera.

**DA3D es lento en wasm.** En siril-cli tarda 4,5 s con 4 hilos; en el navegador, 26,8 s.
NL-Bayes solo va 1,5 veces más lento (1,4 s frente a 0,9). Una foto de 12 MP tiene 12,5 veces
los píxeles de la referencia:
- NL-Bayes: unos 17 s;
- con DA3D: más de 5 minutos.

Por eso «Más detalle» tiene que avisar de que tarda, y la vista previa (copia de 1024 px) es
lo que hace usable la opción.

## G5b: la tarjeta «Ruido» en Editar

Una tarjeta nueva entre Nitidez y Estirado: la reducción de ruido va sobre la imagen lineal,
después de afinar las estrellas.
- **Preajustes**: No / Suave / Media / Fuerte.
- **«Más detalle»**: una casilla que añade DA3D, con el aviso de que tarda unas 20 veces más.

`edicion.js` añade el paso `ruido` a `PASOS`, marcado `base: true`. `comandosLimpieza()` da el
`denoise`, y el resumen dice «Reducción de ruido media · más detalle».

**Vista previa.** Como la nitidez, se hace una sola vez al preparar la copia reducida:

`load resultado` → `pcc` → `resample -maxdim=1024` → `makepsf` + `rl`/`wiener` → `bgnoise` → `denoise` → `bgnoise` → `save edicion-base`

Los dos `bgnoise` tardan milisegundos. Sirven para que la tarjeta diga cuánto ruido queda:
«Queda el 43 % del ruido del fondo; 1,2 s en la vista previa». El ruido que escribe NL-Bayes
no sirve para eso: lo mide con la imagen recortada a [0, 1] y antes de mezclar con `-mod`.

Mientras trabaja:
- la barra dice «Quitando el ruido de la vista previa»;
- «Cancelar» quita la reducción de ruido («Reducción de ruido cancelada.») y deja la nitidez.

En «Aplicar» van la nitidez, el ruido y la edición, con la misma barra y el mismo «Cancelar».

**Ruido y nitidez.** La nitidez Wiener triplica el ruido del fondo (en la copia de 1024 px,
3,8e-3 → 1,25e-2) y le da estructura: anillos alrededor de los detalles. NL-Bayes quita mucho
menos de ese ruido:

| En la copia de la vista previa | Media | Fuerte |
|---|---|---|
| Sin nitidez | queda el 43 % | — |
| Con Richardson-Lucy (10 iteraciones; el ruido sube un 15 %) | queda el 56 % | — |
| Con Wiener (el ruido se triplica) | queda el 72 % | queda el 65 % |

Medido con siril-cli; el motor wasm da lo mismo (72 % en la prueba). La tarjeta lo enseña, así
que se ve el efecto de combinar las dos. Con ruido, mejor Richardson-Lucy que Wiener.

**NL-Bayes es muy sensible a cambios minúsculos.** En el propio siril-cli, perturbar la
entrada ±1e-6 cambia el resultado hasta 1e-2 en algunos sitios (media 4,7e-5): cambia qué
trozos considera parecidos. Por eso:
- después de una deconvolución, el motor wasm y siril-cli no coinciden píxel a píxel. La FFT
  redondea distinto en cada uno (~1e-6), y NL-Bayes lo amplifica;
- sin nada antes, coinciden (G5a: 1e-8).

La prueba compara «Aplicar» con el ruido solo, y de la combinación comprueba el orden y el
efecto.

**Prueba con el motor real** (G5b en `tools/test-ruido-web.sh`, también en CI): un proyecto con
la imagen de referencia como resultado. Desde la pantalla:

| Paso | Resultado |
|---|---|
| Media en la vista previa | queda el 43 %, 1,2 s; se ve la barra |
| «Aplicar» | 3,7 s; `editado.fit` igual que siril-cli (`denoise -mod=0.8` → `autostretch`, con los mismos hilos que el motor de la app): diferencia máxima 6e-8 |
| Con nitidez Wiener | comandos `makepsf` → `wiener` → `denoise`; queda el 72 % |
| «Más detalle» y cancelar la vista previa | el ruido vuelve a «No»; la nitidez sigue |
| Media con más detalle | 31 s en la vista previa de 1024 px |
| Cancelar «Aplicar» con DA3D | para en 0,1 s; `editado.fit` no cambia |

Capturas: `*-editar-ruido` en los 4 modos, con el motor simulado, que escribe lo mismo que
`denoise` y `bgnoise`. Las demás capturas de Editar crecen por la tarjeta nueva.

**G5 completo.** Hecho cuando: prueba con la imagen de referencia. Cumplido: la reducción de
ruido del motor wasm es igual que la de siril-cli, sola (G5a) y desde Editar (G5b).

## Pendiente
- Ver por qué DA3D va 6 veces más lento en wasm (¿FFTW sin SIMD, planes por parche?). En una
  foto de 12 MP, «Más detalle» puede pasar de 5 minutos.
