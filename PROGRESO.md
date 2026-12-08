# Progreso

Cada bloque de trabajo dura unos 30 minutos y termina con commit y push.
Al empezar un bloque, leer este archivo y continuar por el primer bloque pendiente.

Leyenda: ✅ hecho · 🔄 en curso · ⏳ pendiente · 👤 necesita al usuario

## Etapa A · Entorno y referencia

| Bloque | Estado | Fecha | Notas |
|---|---|---|---|
| A1 Repositorio y estructura | ✅ | 2026-12-08 | Estructura, licencia GPL-3, Siril como submódulo en `f33c0b2` (rama de desarrollo 1.5.0) |
| A2 Acceso de red y SDK Android | ⏳ | | Red ya aprobada (entorno "Cyril-Galaxy-S24-Ultra"); falta instalar SDK y NDK |
| A3 Siril nativo en Linux | ⏳ | | |
| A4 Datos de prueba y referencia | ⏳ | | |
| A5 Guardar el entorno | ⏳ | | |
| A6 Toolchain Meson para Android | ⏳ | | |

Las etapas B a I están detalladas en [docs/plan.md](docs/plan.md).

## Datos del proyecto

- Dispositivo de pruebas: Samsung Galaxy S24 Ultra (👤 el usuario prueba los APK).
- Entorno en la nube: "Cyril-Galaxy-S24-Ultra" con acceso a dl.google.com, download.gnome.org,
  heasarc.gsfc.nasa.gov, ftp.gnu.org, www.fftw.org, www.atnf.csiro.au, www.libraw.org y GitHub.
- Sin emulador Android en la nube (no hay KVM): las pruebas en dispositivo las hace el usuario.

## Registro

- **2026-12-08 · A1**: creada la estructura del repositorio y la documentación base.
