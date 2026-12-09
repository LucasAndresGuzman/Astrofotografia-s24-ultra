# A5 · Entorno automático e integración continua

Fecha: 2026-12-09

## Script de preparación del entorno en la nube

Guardado en el entorno "Cyril-Galaxy-S24-Ultra". Se ejecuta al crear cada contenedor nuevo,
antes de que empiece la sesión. Copia de referencia:

```bash
R=astrofotografia-s24-ultra
[ -d "$R" ] || R=Astrofotografia-s24-ultra
if [ -d "$R" ]; then
  cd "$R"
  git submodule update --init --depth 1 siril || echo "AVISO: submódulo siril no actualizado"
  bash tools/setup-android-sdk.sh || echo "AVISO: SDK/NDK de Android no instalado"
  bash tools/build-siril-linux.sh || echo "AVISO: siril-cli de Linux no compilado"
fi
exit 0
```

Nunca falla (termina con `exit 0`), para no bloquear el arranque de la sesión: si un paso
falla, deja un aviso y la sesión lo repite a mano. Probado sobre un clon nuevo: 63 s con el SDK
ya instalado; unos 4 min en un contenedor vacío (paquetes del sistema + SDK 2,5 GB).

Guardado en el entorno el 2026-12-09. Se comprobará de verdad la próxima vez que se cree un
contenedor nuevo; hasta entonces está probado ejecutando sus comandos a mano.

Resultado: `/opt/android-sdk` con NDK r27d y `build/siril-linux/src/siril-cli` listos.

## Integración continua

`.github/workflows/referencia-linux.yml`: en cada push a `main` y en cada pull request,
compila siril-cli en Ubuntu 24.04 y ejecuta `tools/run-reference.sh`. Guarda las métricas, la
vista previa y el log como artefacto. Necesita `python3-numpy` y `python3-pil`.

## Cambio de rutas

Las compilaciones ahora van dentro del repositorio (`build/`, ignorado por git) en lugar de
rutas absolutas, para que los scripts funcionen igual en la nube, en GitHub Actions y en
cualquier ordenador.
