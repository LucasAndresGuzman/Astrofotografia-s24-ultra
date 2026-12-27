# Astrofotografía S24 Ultra

Port de [Siril](https://siril.org) (procesado de imágenes astronómicas) a una app Android
pensada para el Samsung Galaxy S24 Ultra.

La idea es reutilizar sin cambios de lógica el motor de Siril (C/C++) y sustituir solo su
interfaz GTK por una app nativa en Kotlin + Jetpack Compose que lo controla con el mismo
lenguaje de comandos que usan los scripts de Siril.

```
Kotlin + Compose (app)  ──JNI──▶  libsiril.so (motor de Siril sin GTK)  ──▶  glib, cfitsio, OpenCV… (NDK)
```

## Estado

En desarrollo, por bloques de 30 minutos. Ver [PROGRESO.md](PROGRESO.md) y el
[plan completo](docs/plan.md).

## Estructura

| Carpeta | Contenido |
|---|---|
| `siril/` | Submódulo con el código oficial de Siril (GitLab `free-astro/siril`), fijado a un commit |
| `native/cross/` | Archivos *cross-file* de Meson para compilar con el NDK |
| `native/deps/` | Recetas para compilar las dependencias de Siril para Android |
| `native/patches/` | Parches mínimos sobre Siril, aplicados en orden al compilar |
| `android/` | Proyecto Gradle de la app (módulos `app` y `core`) |
| `tools/` | Scripts auxiliares: datos de prueba, prueba en el teléfono vía `adb` |
| `data/` | Datos de prueba pequeños y resultados de referencia |
| `docs/` | Plan, decisiones de arquitectura (`adr/`) y notas técnicas |

El código de Siril no se modifica dentro del submódulo: todos los cambios viven en
`native/patches/` para poder actualizar a nuevas versiones de Siril con facilidad.

## Clonar

```sh
git clone --recurse-submodules https://github.com/LucasAndresGuzman/astrofotografia-s24-ultra
```

## Licencia

GPL-3.0 o posterior, igual que Siril (ver [LICENSE](LICENSE)). Siril es © Team free-astro.
Las licencias de todo lo que
lleva la app están en `web/app/licencias/` y se leen en la propia app, en Ajustes → Licencias y créditos.
