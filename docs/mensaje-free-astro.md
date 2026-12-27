# Mensaje al equipo de Siril (borrador)

> **Sin enviar.** Decidido el 2026-12-27: por el momento no se manda. Queda guardado por si más
> adelante quieres enviarlo tú.

## Antes de enviarlo

- **Dónde:** su [guía para contribuir](https://gitlab.com/free-astro/siril-contrib-doc) pide abrir
  primero un [ticket en GitLab](https://gitlab.com/free-astro/siril/-/issues/new) con la etiqueta
  **feature**. Hace falta una cuenta de GitLab. Los fallos van aparte, un ticket cada uno.
- **Orden:** primero el mensaje. Los tres tickets de abajo se pueden abrir a la vez o después.
- **Firma:** cambia `[your name]` por el nombre o alias que quieras hacer público.
- **Asistente de IA:** el mensaje dice que el trabajo se hizo con uno. No encontré ninguna norma
  suya sobre esto (miré CONTRIBUTING.md, la plantilla de *merge requests* y la guía), por eso se
  les pregunta. Quien envía un parche tiene que poder responder a la revisión.
- **Caduca:** los fallos se comprobaron en su commit `7c761ce` (25-12-2026). Si pasan semanas,
  hay que repetir la comprobación; varios que teníamos apuntados ya los habían corregido ellos
  ([notas](notas/i5-contacto.md)).

## Mensaje (inglés)

**Title:** Unofficial port of the headless engine to WebAssembly: three bug fixes, and how to coordinate

> Hello, and thank you for Siril.
>
> I maintain ASTRO, an unofficial GPL-3.0-or-later project that runs the headless Siril engine in
> the browser, compiled to WebAssembly. It is aimed at people who take night-sky photos with a
> phone. Everything is processed on the device.
>
> - App: https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/
> - Code: https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra
>
> Siril is an unmodified submodule (currently 7c761ce) plus 17 numbered patches in
> `native/patches/`. The interface is separate and drives the engine with script commands. The app
> credits Siril and your team, and says that it is not an official version and that its problems
> are not your fault. The user guide asks people to report problems to us, not to you.
>
> The port and its patches were written with substantial help from an AI coding assistant. I would
> rather say so up front, and I will follow whatever rule you have about it.
>
> **Bugs.** I reproduced these three with siril-cli on master (7c761ce, Linux, no GUI). I have a
> fix for each; they apply to that commit, and with the three of them my test cases work:
>
> 1. `platesolve` fails on wide fields (tested at 32"/px, 18° wide).
> 2. The local KStars catalogues are ignored unless the 1.4 GB NOMAD file is present.
> 3. `wavelet` writes its temporary file to a truncated path when the temp directory path is long.
>
> **Small portability fixes**, which do not affect a normal desktop build: gdk-pixbuf required
> without the GUI, two missing standard includes, and two callbacks whose signatures do not match
> their type (WebAssembly aborts on those).
>
> **Two command additions** the app needed, if they interest you: a `curves` command, and a way to
> give `subsky` its sample positions from a script.
>
> My questions:
>
> 1. Are you interested in any of this? If so, would you like one ticket and merge request per fix?
> 2. Do you accept contributions prepared with an AI assistant? Under what conditions?
> 3. Is there anything about the name, the credits or the way we present the app that you would
>    like changed?
>
> There is no hurry, and "no, thanks" is a perfectly good answer. The Android and WebAssembly
> patches can stay on our side.
>
> Clear skies,
> [your name]

## El mismo mensaje, en español

> Hola, y gracias por Siril.
>
> Mantengo ASTRO, un proyecto no oficial con licencia GPL-3.0 o posterior que ejecuta el motor de
> Siril sin interfaz en el navegador, compilado a WebAssembly. Está pensado para quien hace fotos
> del cielo con el móvil. Todo se procesa en el dispositivo. *(Enlaces a la app y al código.)*
>
> Siril va como submódulo sin modificar (ahora 7c761ce), más 17 parches numerados en
> `native/patches/`. La interfaz es aparte y controla el motor con comandos de script. La app da
> crédito a Siril y a vuestro equipo, y dice que no es una versión oficial y que sus fallos no son
> culpa vuestra. La guía de uso pide que los problemas se nos cuenten a nosotros, no a vosotros.
>
> El port y sus parches se escribieron con mucha ayuda de un asistente de programación de IA.
> Prefiero decirlo desde el principio, y seguiré la norma que tengáis.
>
> **Fallos.** Reproduje estos tres con siril-cli en master (7c761ce, Linux, sin interfaz). Tengo
> un arreglo para cada uno; aplican sobre ese commit y, con los tres puestos, mis casos funcionan:
>
> 1. `platesolve` falla con campos anchos (probado a 32″/px y 18° de ancho).
> 2. Los catálogos locales de KStars se ignoran si falta el archivo NOMAD, de 1,4 GB.
> 3. `wavelet` escribe su archivo temporal en una ruta cortada cuando la de la carpeta temporal es larga.
>
> **Arreglos pequeños de portabilidad**, que no afectan a una compilación normal de escritorio:
> gdk-pixbuf obligatorio sin la interfaz, dos cabeceras estándar que faltan y dos funciones cuya
> firma no coincide con su tipo (WebAssembly aborta con ellas).
>
> **Dos añadidos a los comandos** que la app necesitaba, por si os interesan: un comando `curves` y
> una forma de dar a `subsky` la posición de las muestras desde un script.
>
> Mis preguntas:
>
> 1. ¿Os interesa algo de esto? Si es así, ¿preferís un ticket y un *merge request* por arreglo?
> 2. ¿Aceptáis contribuciones preparadas con un asistente de IA? ¿Con qué condiciones?
> 3. ¿Hay algo del nombre, los créditos o la forma de presentar la app que queráis cambiar?
>
> No hay prisa, y «no, gracias» es una respuesta perfectamente válida. Los parches de Android y
> WebAssembly pueden quedarse de nuestro lado.
>
> Cielos despejados,
> [tu nombre]

## Los tres tickets (inglés, con los apartados de su plantilla)

Común a los tres — **Siril version:** master 7c761ce (1.5.0 dev), siril-cli built with
`-Dgtk=false`. **Operating System:** Linux (Ubuntu 24.04). **Package:** built from source.

### 1. platesolve fails on wide fields (about 30"/px and more)

**Description.** With phone images the near search never finds a solution, even when the centre
given is only 4° off. Causes found in `astrometry_solver.c` and `match.c`:

- The near search fetches stars within the search radius only, not that radius plus half the
  field, so centres near the edge miss most of their stars.
- Its centres are half a field apart, but a solve tolerates only about 0.6° of error.
- The TRANS sanity check (0.1) and the match radius (5) are absolute values in arcsec. At
  30–160"/px they are a small fraction of a pixel.

**Reproduction.** A 2000×1500 image of Orion at 32.3"/px, centre 83.0, −1.5 (attach
`foto0.fit`, a synthetic field drawn from Tycho-2 stars), with the local KStars catalogues:

```
load foto0
platesolve 83.8200,-5.3900 -focal=111.00 -pixelsize=17.307 -nocrop -radius=10.0
```

**Expected:** solved. **Actual:** `Fetched 220 stars from Tycho-2+NOMAD catalogue`, then
`Siril near solver could not find a solution over the search radius (10.0 deg)`.

**Additional information.** With the [proposed patch](https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra/blob/main/native/patches/0015-platesolve-campos-anchos.patch)
it fetches 1885 stars and solves. My NOMAD file was an empty placeholder; the limit magnitude for
this field is about 9, so NOMAD is not needed.

### 2. Local KStars catalogues are ignored when NOMAD is missing

**Description.** `local_kstars_available()` needs all four files, including USNO-NOMAD-1e8
(1.4 GB). Without it, Siril ignores the other three and goes online, although Tycho-2 is enough
for wide fields.

**Reproduction.** Set the paths of namedstars, unnamedstars and deepstars (Tycho-2), leave NOMAD
missing, and run the same `platesolve` as above.

**Expected:** the local catalogues are used. **Actual:** `Plate solving image from online Tycho-2`,
which fails without a connection.

**Additional information.** The [proposed patch](https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra/blob/main/native/patches/0014-catalogo-local-sin-nomad.patch)
makes NOMAD optional and skips it when it is missing.
For this image, the fix of ticket 1 is needed too.

### 3. wavelet writes to a truncated path when the temp directory is long

**Description.** `wave_io_name()` in `io_wave.c` copies the path into an 80-character string
(`STRING_SIZE`). A longer path is cut without warning. If the cut path can be written, the file
is left there, outside the temp directory; if not, the command fails.

**Reproduction.** Set `TMPDIR` to an existing directory whose path is over 80 characters:

```
load foto0
wavelet 4 1
```

**Expected:** `r_rawdata.wave` inside `TMPDIR`. **Actual:** a 48 MB file outside it, at the same
path cut to 79 characters, while the command reports success.

**Additional information.** With the [proposed patch](https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra/blob/main/native/patches/0006-wave-ruta-larga.patch)
the file goes to the right place.
