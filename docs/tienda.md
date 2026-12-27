# Ficha de tienda

Todo lo que piden Google Play y F-Droid para publicar ASTRO, menos la app en sí: el APK sale del
bloque I1, que sigue en pausa con la app Android.

## Qué hay

En `fastlane/metadata/android/`, en español (`es-ES`) e inglés (`en-US`). F-Droid lee esa carpeta
tal cual; en Google Play se copia a mano o con *fastlane supply*.

| Archivo | Para qué | Límite |
|---|---|---|
| `title.txt` | Nombre en la tienda | 30 caracteres |
| `short_description.txt` | Descripción breve | 80 |
| `full_description.txt` | Descripción completa | 4000 |
| `images/icon.png` | Icono, 512×512 (sale de `web/app/icono.svg`) | 1 MB |
| `images/featureGraphic.png` | Imagen de cabecera, 1024×500 | sin transparencia |
| `images/phoneScreenshots/1…6.png` | Capturas de móvil, 1080×1920 | 8 |

**Política de privacidad**: <https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/privacidad.html>

## Las capturas

```sh
tools/capturas-tienda.sh             # con fotos simuladas de Orión
tools/capturas-tienda.sh CARPETA     # con fotos propias de Orión, en JPEG
tools/comprobar-tienda.py            # textos, medidas y política
```

Hace el recorrido completo con el motor real, en los dos idiomas, en menos de dos minutos. Las fotos son
**simuladas**: las estrellas son las de verdad (catálogo Tycho-2), pero nadie las fotografió. Antes de
publicar conviene cambiarlas por una sesión propia: una foto real enseña lo que la app consigue de verdad.

Las capturas son de la versión web. Cuando exista el APK hay que rehacerlas en él si algo se ve distinto.

## Respuestas para «Seguridad de los datos» (Google Play)

| Pregunta | Respuesta | Por qué |
|---|---|---|
| ¿Recoge o comparte datos de usuario? | No | Las fotos se procesan en el dispositivo; no hay servidor propio, cuentas, anuncios ni estadísticas |
| ¿Hay forma de pedir que se borren los datos? | No aplica | No se recoge nada; lo guardado se borra al eliminar el proyecto o los datos de la app |
| Público objetivo y anuncios | Sin anuncios | |

Google no cuenta como «recogida» lo que se procesa solo en el dispositivo ni lo que la persona comparte
por su cuenta. **Hay que repasarlo con el APK delante** (I1): ahí se verá qué permisos declara y de dónde
baja los catálogos, y la política, que hoy habla del navegador, tendrá que decirlo.

## 👤 Lo que solo puede hacer el usuario

1. Decidir dónde se publica: F-Droid, Google Play o los dos.
2. Para Google Play:
   - abrir la cuenta de desarrollador, con verificación de identidad y pago de alta (mirar el precio en
     la página de Google);
   - dar un correo de contacto, que **se ve en la ficha**: mejor uno hecho para la app;
   - si la cuenta es personal y nueva, hacer antes una
     [prueba cerrada con 12 personas durante 14 días seguidos](https://support.google.com/googleplay/android-developer/answer/14151465).
3. Cambiar las fotos simuladas por propias, si quiere.
