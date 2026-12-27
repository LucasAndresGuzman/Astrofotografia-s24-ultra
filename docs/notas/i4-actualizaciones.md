# I4 · Integración continua y actualizaciones

Hecho cuando: «Una actualización de Siril aplicada sin conflictos». Cumplido: de `f33c0b2` (8-12-2026) a
`7c761ce` (25-12-2026), 58 commits. Cómo se repite: [docs/actualizar-siril.md](../actualizar-siril.md).

## Qué hay

- `tools/actualizar-siril.sh`: lleva los parches a otra versión de Siril.
- Etiquetas `v*`: la integración continua hace todas las pruebas y guarda el paquete de esa versión
  (`tools/empaquetar-web.sh`). Probado a mano el paquete, abierto en Chromium como dice su LEEME; el flujo con
  una etiqueta de verdad, sin probar: no se ha creado ninguna. Falta el APK (I1).

## La actualización

De 21 parches, 14 encajaron solos, 2 hubo que retocarlos y 5 sobran:

| Parche | Qué pasó |
|---|---|
| 0005, 0010, 0018, 0019 | Sobran: Siril ya lo hace |
| 0011 | Encajaba, pero sobra: el historial de `ght` lo escribe ahora el trabajo |
| 0012 `curves` | Quitada la parte de `satu`, que ya arreglaron |
| 0016 historial | Quitada la parte de la deconvolución, que ya guarda el historial como los demás |

## Qué cambia para quien usa la app

Mismas fotos y mismos comandos con el Siril de antes y el nuevo (12 tomas apiladas; `autostretch`, `asinh`,
`ght`, `satu`, `curves`, `subsky` y `denoise`): idéntico, salvo `asinh`, en el 0,03 % de los píxeles, por su
arreglo del recorte de color (`ca428fe`).

**La nitidez es otra.** Siril rehízo la deconvolución. Imagen de referencia, siril-cli:

| | Ruido del fondo | FWHM (3,62 px antes) |
|---|---|---|
| Antes: `rl -mul -iters=10` | ×1,05 | 2,59 px |
| Antes: con suavizado, 30 iteraciones | ×1,12 | 2,22 px |
| **Ahora: `rl -iters=10`** | **×1,00** | 2,82 px |
| Ahora: `rl -iters=10 -noreg` | ×1,19 | 2,61 px |

Las estrellas quedan algo menos finas porque Siril mide ahora una PSF más estrecha que la estrella, para no
dejar cercos, y trata cada color por separado. En el motor web, 2,2 s donde G4 midió 3,8 s.

- `rl` sin opciones ya no aumenta el ruido (regularización por wavelets) y protege del cerco oscuro. En la
  tarjeta Nitidez, «Suavizar el ruido» es eso y viene **activado**; sin él, `-noreg`. Los proyectos guardados
  conservan lo que tenían elegido.
- `leerPsf()` lee los mensajes nuevos de `makepsf`.
- Con una deconvolución cancelada, Siril ya no dice que terminó bien.

## Fallos encontrados

- `siril-cli` de Linux enseñaba nuestro commit como versión de Siril tras actualizar: ninja reconfiguraba sin
  `GIT_DIR`. Ahora, con otra versión de Siril, se compila desde cero.
- La prueba de G4 pedía que ningún píxel cambiara más de 2e-3 entre el motor web y siril-cli. La regularización
  nueva decide con un umbral y un redondeo cambia unos pocos: siril-cli con 4 hilos y con 1 difiere consigo
  mismo en 42 píxeles, hasta 7e-3. Solo para ese caso se admite uno de cada 10.000.
