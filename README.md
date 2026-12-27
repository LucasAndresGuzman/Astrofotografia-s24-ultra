# Astrofotografía S24 Ultra · ASTRO

**ASTRO** junta y edita fotos del cielo en el propio móvil, con el motor de
[Siril](https://siril.org) (procesado de imágenes astronómicas) compilado a WebAssembly.
Está pensada para el Samsung Galaxy S24 Ultra y funciona en Chrome, sin instalar nada y sin
subir las fotos.

- **Abrir la app:** <https://lucasandresguzman.github.io/Astrofotografia-s24-ultra/app/>
- **[Guía de uso](docs/guia-de-uso.md)**

Es una adaptación independiente, no una versión oficial de Siril. El motor (C/C++) se usa con
los parches mínimos y sin su interfaz GTK: una interfaz HTML lo controla con el mismo lenguaje
de comandos que usan los scripts de Siril.

```
Interfaz HTML (web/app)  ──▶  Siril sin GTK (WebAssembly)  ──▶  glib, cfitsio, OpenCV…
```

La misma interfaz servirá para una app Android con el motor nativo (`android/`), en pausa
mientras se termina la versión web.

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
| `web/` | La app: interfaz HTML (`app/`), arranque del motor (`motor/`) y pruebas (`pruebas/`) |
| `android/` | Proyecto Gradle de la app (módulos `app` y `core`) |
| `tools/` | Scripts auxiliares: datos de prueba, prueba en el teléfono vía `adb` |
| `data/` | Datos de prueba pequeños y resultados de referencia |
| `fastlane/` | Ficha de tienda: textos, icono y capturas (ver [docs/tienda.md](docs/tienda.md)) |
| `docs/` | Guía de uso, plan, decisiones de arquitectura (`adr/`) y notas técnicas |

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
