Scripts auxiliares: generación de datos de prueba, prueba en el teléfono vía adb.

- `build-paquete.sh` (C4): monta, verifica con readelf, autoprueba y empaqueta
  `build/paquete/siril-android-arm64.tar.gz`.
- `push-and-run.sh` (C4/C5): en el ordenador, copia el paquete al teléfono por adb, ejecuta
  `probar.sh` y trae el informe a `./informe-galaxy/`.
- `make-wcs.py`: FITS mínimo con WCS en M42 para probar `catsearch` (C3/C4).
- `testdata.py escena`: escena de las tomas para `native/runtime/generar-tomas.c` (C4).
