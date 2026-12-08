# Instrucciones para las sesiones de trabajo

Proyecto: port de Siril a Android para el Galaxy S24 Ultra. Idioma del proyecto: español.

## Método

- Se trabaja por bloques de unos 30 minutos definidos en `docs/plan.md`.
- Al empezar: leer `PROGRESO.md` y continuar por el primer bloque pendiente.
- Al terminar cada bloque: actualizar `PROGRESO.md` (estado, fecha, notas y una línea en el
  registro), hacer commit y push. Si el bloque no cabe en 30 minutos, cortarlo en un punto
  estable, anotar qué falta y seguir en el siguiente.
- Cada bloque debe acabar con una comprobación objetiva ("Hecho cuando" del plan).

## Reglas técnicas

- No editar archivos dentro de `siril/` (submódulo). Los cambios sobre Siril van como parches
  numerados en `native/patches/` (`0001-descripcion.patch`, …).
- Para actualizar Siril: mover el submódulo a otro commit y comprobar que los parches aplican.
- Destino Android: `arm64-v8a`, minSdk 29, targetSdk 35, NDK r27.
- Siril se compila sin GTK (`-Dgtk=false`); la app controla el motor con comandos de script.
- No hay emulador en la nube: las pruebas en dispositivo las hace el usuario con su Galaxy.
  Para verificar en la nube, usar pruebas en la JVM, capturas con Roborazzi y el build
  nativo de Linux como referencia.
- Licencia GPL-3.0-or-later: todo el código del repositorio se publica bajo esa licencia.
