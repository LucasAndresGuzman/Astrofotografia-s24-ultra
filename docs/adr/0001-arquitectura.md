# ADR 0001 · Arquitectura del port

- Estado: aceptada
- Fecha: 2026-12-08

## Contexto

Siril (~301 000 líneas de C/C++) separa su motor de cálculo de la interfaz GTK4 mediante
`core/gui_iface` y ofrece un modo sin interfaz (`siril-cli`) controlado por 226 comandos de
script. GTK4 no es viable en Android; el resto de dependencias (glib, cfitsio, wcslib, FFTW,
GSL, lcms2, OpenCV, LibRaw…) puede compilarse con el NDK.

## Decisión

1. Reutilizar el motor de Siril sin cambios de lógica, compilado con Meson y el NDK para
   `arm64-v8a`, primero como `siril-cli` (prueba de concepto) y después como `libsiril.so`.
2. Interfaz nueva en Kotlin + Jetpack Compose. La app controla el motor enviando comandos de
   script de Siril a través de un puente JNI fino (`exec`, `cancel`, log, progreso, vista previa).
3. Siril como submódulo fijado a un commit; cambios solo como parches en `native/patches/`.
4. Licencia GPL-3.0-or-later para todo el proyecto.

## Consecuencias

- Cada versión nueva de Siril se incorpora moviendo el submódulo y reaplicando parches.
- La app hereda el comportamiento probado de Siril; los resultados se pueden comparar con
  `siril-cli` en Linux.
- El tamaño del APK y el uso de memoria son los riesgos principales (ver `docs/plan.md`).
