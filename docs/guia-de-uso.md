# Guía de uso de ASTRO

ASTRO junta muchas fotos del cielo en una sola, más limpia y con más detalle, y te deja
editarla. Trabaja en tu propio dispositivo: las fotos no se suben a ningún sitio.

**Abrir la app:** <https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/>

Está pensada para Chrome en el Galaxy S24 Ultra, y también va en tabletas y ordenadores.

> **Sin señal en el campo:** la página necesita internet para abrirse. Ábrela antes de salir y
> no cierres la pestaña, o haz las fotos allí y procésalas en casa.

[Las fotos](#1-hacer-las-fotos) · [Proyecto](#2-crear-el-proyecto) ·
[Procesar](#3-procesar) · [Ver](#4-ver-el-resultado) · [Editar](#5-editar) ·
[Exportar](#6-exportar-y-compartir) · [Reconocer el cielo](#7-reconocer-el-cielo) ·
[Ajustes](#8-ajustes-para-el-móvil) · [Problemas](#si-algo-va-mal)

## Probarla sin fotos

En la pestaña **Apilar**, pulsa **Probar con 20 tomas de ejemplo** (la app
fabrica esas fotos en el momento: ocupan 230 MB, pero no se descargan) y después **Apilar**. Esa pestaña sirve para una prueba rápida. Para guardar el trabajo y
editarlo, usa un proyecto.

## 1. Hacer las fotos

- **Trípode**, y temporizador de 2 s para no mover el móvil al disparar.
- **Modo Pro** de la cámara: enfoque manual a infinito, ISO entre 800 y 3200 y balance de
  blancos fijo. Si puedes, guarda en RAW (DNG): conserva más que el JPEG.
- **Exposición corta**, porque el cielo se mueve y las estrellas salen alargadas. Valores para
  empezar, con trípode fijo:

  | Cámara | Exposición máxima aproximada |
  |---|---|
  | 1× | 15–20 s |
  | 3× | 7 s |
  | 5× | 4 s |

- **De 15 a 30 fotos iguales** del mismo trozo de cielo. Cuantas más, menos ruido.

Esas son las fotos de **luz**, y con ellas basta. Hay otras tres clases, opcionales, que
corrigen defectos de la cámara:

| Tipo | Qué corrige | Cómo se hace |
|---|---|---|
| **oscura** | puntos brillantes y ruido del sensor | lente tapada, con la misma ISO, exposición y temperatura |
| **plana** | esquinas oscuras y manchas | superficie blanca uniforme, con la misma lente y el mismo enfoque |
| **bias** | señal de base del sensor | lente tapada, con la misma ISO y la exposición más corta |

Haz de 10 a 20 de cada clase, todas en RAW (DNG) y sin recortar, igual que las del cielo. Si solo
puedes hacer una, que sean las oscuras, justo al terminar. Con JPEG corrigen poco, porque el móvil ya quitó ruido
a su manera.

## 2. Crear el proyecto

1. En **Proyectos**, pulsa **Nuevo proyecto** y ponle nombre.
2. Pulsa **Elegir fotos** y selecciónalas todas a la vez.
3. Revisa el tipo de cada foto. ASTRO lo deduce del archivo o de su nombre; si no encuentra
   pistas, la toma como **luz**. Las oscuras hechas con el móvil suelen necesitar que las marques.
4. Pulsa **Importar**.

<img src="img/guia-proyecto.png" width="300" alt="Un proyecto con sus tomas de luz y oscuras">

Para las fotos de calibración, pulsa **Añadir darks, flats o bias** y usa el botón de cada clase:
**Añadir oscuras (darks)**, **Añadir planas (flats)** o **Añadir bias**. Así no hay que marcarlas una
a una. Al procesar, ASTRO las aplica solo. La pestaña **Apilar** no las usa: hace falta un proyecto.

### Guardar una copia

Los proyectos viven solo en el navegador de tu dispositivo: si borras los datos de Chrome, se pierden.
En el proyecto, pulsa **Guardar copia**: baja a Descargas un archivo .zip con las fotos, el resultado
y las ediciones. Cópialo también a un ordenador o a la nube.

Para recuperarlo, en **Proyectos** pulsa **Abrir una copia** y elige ese archivo. Si ya tienes un
proyecto con ese nombre, no se toca: el de la copia se abre aparte.

Las fotos se copian al proyecto y las originales no se tocan. Si te equivocas de tipo, toca las
miniaturas y usa **Pasar a**.

## 3. Procesar

1. En el proyecto, pulsa **Procesar**. Hacen falta al menos 2 fotos de luz.
2. Mira que la cámara sea la correcta: **RAW color** para DNG del móvil, **JPEG/TIFF** para JPEG,
   **Mono** para cámaras en blanco y negro.
3. Pulsa **Procesar** y espera sin salir de la página, con la pantalla encendida.

ASTRO calibra las fotos, las alinea por las estrellas y las junta. Al terminar dice cuántas pudo
alinear y, si alguna se quedó fuera, cuál y por qué. El resultado se ve oscuro o con el fondo anaranjado hasta que lo editas: es normal.

Lo normal sirve casi siempre. Si quieres otra cosa, abre **Opciones de apilado** antes de procesar
(se guardan en el proyecto):

| Quieres… | Elige |
|---|---|
| el recorrido de las estrellas en el cielo | **Estrellas** → **Trazas** (con trípode y sin pausas entre fotos) |
| descartar las fotos peores: movidas, con nubes | **Fotos que se usan** → 90 % o 75 % |
| quitar los bordes con más ruido | **Bordes** → **Recortar** |
| no perder nada de lo que salió en alguna foto | **Bordes** → **Completo** |

## 4. Ver el resultado

**Ver resultado** abre el visor. Pellizca para acercar, arrastra para moverte y toca dos veces
para verlo a tamaño real.

## 5. Editar

Pulsa **Editar**. La vista previa cambia mientras tocas, y **↶ Deshacer** vuelve atrás.

**Para empezar**, esto suele bastar:

1. **Fondo** → **Automático**: quita el resplandor de la ciudad o de la Luna.
2. **Estirado** → **Automático**: aclara lo débil sin quemar las estrellas.
3. **Ruido** → **Suave**.
4. **Color**: sube un poco la saturación.
5. **Aplicar al resultado**.

<img src="img/guia-editar.png" width="300" alt="La pantalla de edición, con la vista previa arriba">

Cuando quieras más control:

| Tarjeta | Para qué sirve |
|---|---|
| **Color fotométrico** | Corrige el color comparando las estrellas con un catálogo. Pide [reconocer el cielo](#7-reconocer-el-cielo) antes. |
| **Fondo** → **A mano** | Pones tú los puntos de cielo vacío. Útil si hay una nebulosa grande. |
| **Nitidez** | Afina las estrellas. Tarda; si aparecen cercos oscuros, bájala. |
| **Estirado** → **Asinh** o **GHT** | Más control sobre el brillo. |
| **Curvas** | Ajusta sombras, medios tonos y luces. |
| **Zona pintada** | Cambia solo la parte que pintes, con el dedo o el S Pen. |

La edición no estropea nada: el resultado original se conserva y puedes empezar de nuevo.

## 6. Exportar y compartir

1. Pulsa **Exportar** y elige el formato:
   - **JPG**, para compartir;
   - **PNG** o **TIFF** de 16 bits, para seguir en otro editor de fotos;
   - **FITS**, para programas de astronomía.
2. Pulsa **Preparar archivo** y luego **Compartir** o **Descargar**.

**Editada** es tu versión final. **Lineal** es el resultado sin editar: casi negro a simple vista.

## 7. Reconocer el cielo

ASTRO puede averiguar a qué parte del cielo apunta la foto y escribir los nombres encima.

1. La primera vez, en **Ajustes**, busca **Catálogos de estrellas** y pulsa **Descargar** (39 MB).
2. En el proyecto ya procesado, pulsa **Astrometría**.
3. En **¿Qué hay cerca del centro?** escribe un objeto, estrella o constelación a menos de unos
   10° del centro: «Orión», «M42», «Cruz del Sur»…
4. Comprueba la cámara (**1×**, **3×**, **5×**) y pulsa **Resolver**.
5. Vuelve al visor: **Constelaciones**, **Objetos** y **Estrellas** se encienden y apagan.

<img src="img/guia-visor.png" width="300" alt="El visor con un objeto y una estrella señalados">

Con el gran angular (**0,6×**) no está probado y puede fallar.

## 8. Ajustes para el móvil

| Si… | Haz esto en **Ajustes** |
|---|---|
| usas fotos de 50 o 200 MP | **Resolución** → **Mitad** o **Un cuarto** |
| Chrome se cierra al procesar | baja el **Límite de memoria del motor** |
| el móvil se calienta mucho | baja los **Hilos** |
| estás a oscuras junto al telescopio | **Rojo nocturno** (también con la luna de arriba) |
| quieres saber qué va más rápido en tu móvil | **Velocidad** → **Medir** |

Con teclado, por ejemplo en DeX, **Abrir la consola** deja escribir comandos y scripts de Siril.

## Dónde están mis proyectos

En el almacenamiento de Chrome de ese dispositivo. No hay copia en la nube, así que:

- se pierden si borras los datos del sitio o de Chrome;
- en una ventana de incógnito desaparecen al cerrarla;
- no aparecen en otro móvil ni en otro navegador.

**Exporta lo que quieras conservar** y no borres las fotos originales.

## Si algo va mal

| Qué pasa | Qué probar |
|---|---|
| Falla la alineación o quedan fotos fuera | Quita las fotos movidas o con nubes. Con pocas estrellas visibles, expón un poco más o sube la ISO. |
| Las estrellas salen alargadas | La exposición fue larga: usa los valores de la [tabla](#1-hacer-las-fotos). |
| Fondo anaranjado o desigual | **Fondo** → **Automático**; con nebulosas grandes, **A mano**. |
| No reconoce el cielo | Elige un objeto más cercano al centro y revisa la cámara. |
| No hay espacio | Borra proyectos viejos, después de guardar una copia. |
| Chrome se cierra | Baja la resolución y el límite de memoria en **Ajustes**. |

**Para avisar de un fallo:** en **Ajustes**, pulsa **Copiar datos para un informe** y pégalo en una
[incidencia de GitHub](https://github.com/LucasAndresGuzman/Astrofotografia-s24-ultra/issues),
contando qué hiciste y qué pasó. Lleva la versión, el navegador y el último error, sin nombres
de proyectos ni de fotos. Las incidencias son públicas.

## Quién hace qué

El procesado lo hace [Siril](https://siril.org), del equipo free-astro. ASTRO es una adaptación
independiente, no una versión oficial: si algo falla aquí, avisa a este proyecto y no a ellos.
Es software libre (GPL-3.0 o posterior); las licencias están en **Licencias y créditos**, dentro de **Ajustes**.
