# C5 · Prueba de siril-cli en el Galaxy

Plan: «Tú ejecutas el script (o me conectas tu ordenador) con 20 fotos». Hecho cuando:
«siril-cli apila en el teléfono. Hito: fase 0 completa».

## Qué paquete se prueba

`build/paquete/siril-android-arm64.tar.gz` de C4/C4b (13,4 MB), el mismo que pasó
`probar.sh` con qemu-user sobre el sistema de Android 15 (C4b).

SHA-256: `91e3b0114a3028cd4b8ac48484936c3dae371fc4f3d54db7c5e57f69d57adf20`

Desde entonces solo han entrado parches de Siril para WebAssembly:
- 0007 añade includes estándar;
- 0008 va bajo `__EMSCRIPTEN__`;
- 0009 corrige firmas de funciones, sin cambiar lo que hace el código.

Nada de eso cambia el binario de Android en lo que se prueba, así que no se ha recompilado.

## Cómo llega al teléfono

El usuario solo tiene el teléfono, así que se descarta adb (`tools/push-and-run.sh`).
- Una versión (release) de GitHub con el paquete quedó pendiente: crearla publica un binario
  en el repositorio y necesita el permiso del usuario.
- Por eso el paquete se envió como archivo en la conversación de Claude. Desde la app se
  guarda en Descargas.

Las 20 tomas no se descargan: `probar.sh` las genera en el propio teléfono con
`generar-tomas`.

## Pasos en el Galaxy (Termux)

1. Instalar Termux desde F-Droid o desde las versiones de GitHub de termux-app. La versión
   de Google Play apunta a un targetSdk moderno y puede impedir ejecutar binarios desde
   `~`.
2. En Termux, dar acceso a Descargas con `termux-setup-storage` y aceptar el permiso.
3. Ejecutar las pruebas:
   ```
   cd ~
   sha256sum /sdcard/Download/siril-android-arm64.tar.gz
   tar xzf /sdcard/Download/siril-android-arm64.tar.gz
   cd siril
   sh probar.sh
   ```
4. Devolver el informe: copiar la salida de `cat datos/informe/resumen.txt`, o empaquetar
   el informe completo con
   `tar czf /sdcard/Download/informe-galaxy.tar.gz -C datos informe`.

Durante el apilado hacen falta unos 700 MB libres, que `probar.sh` libera al terminar.
`probar.sh` hace 4 pruebas con 21 comprobaciones:
- entorno;
- apilado, que comprueba alineación y ruido con los mismos límites que en Linux;
- funciones: FFTW, ondículas, OpenCV, GSL y cairo/pango;
- tubería `-p`.

## Estado

🔄 Esperando el informe del Galaxy. Con `RESULTADO: todo OK (21 comprobaciones)` el bloque
queda hecho (fase 0 completa). Si algo falla, los registros de `datos/informe/` son el
punto de partida de C6.
