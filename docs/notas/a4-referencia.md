# A4 · Datos de prueba y resultado de referencia

Fecha: 2026-12-08 · siril-cli 1.5.0-f33c0b2 (Linux x86_64, 4 hilos)

## Cómo se ejecuta

```sh
tools/run-reference.sh            # genera, procesa y comprueba (≈5 s)
```

1. `tools/testdata.py generate` crea 20 tomas FITS RGB de 1200×800 (semilla 42, reproducibles):
   450 estrellas, nebulosa de color, gradiente de fondo, ruido gaussiano σ = 0,04 por canal y
   40 píxeles calientes fijos del sensor. Cada toma, salvo la primera, se desplaza hasta ±35/±25 px
   y gira hasta ±1,2°. También guarda `truth.fits`: la escena sin ruido en el marco de la toma 1.
2. `data/reference/pipeline.ssf` (comandos reales de Siril): `convert` → `register` (alineación
   global por estrellas) → `stack rej 3 3 -norm=addscale -output_norm -32b`.
3. `tools/testdata.py metrics` compara con la verdad y con los movimientos reales, y
   `data/reference/limits.json` fija los límites de aceptación.

Los datos generados (231 MB) van a `data/generated/` y no se suben al repositorio.

## Resultado de referencia (`data/reference/metrics-linux.json`)

| Métrica | Valor | Límite |
|---|---|---|
| Error RMS de una toma frente a la verdad | 0,0401 | |
| Error RMS del apilado frente a la verdad | 0,0063 | |
| Mejora (una toma / apilado) | **×6,35** | ≥ 5 |
| Tomas alineadas | 20 de 20 | ≥ 20 |
| Error máximo de giro | 0,006° | ≤ 0,05° |
| Error máximo de desplazamiento | 0,19 px | ≤ 0,5 px |
| Exceso máximo en píxeles calientes (eran +0,92) | 0,058 | ≤ 0,15 |

Tiempo de Siril: 2,7 s (alineación + apilado). La mejora supera √20 ≈ 4,5 porque la
interpolación al alinear también suaviza el ruido fino.

`preview-linux.jpg`: mitad izquierda una toma, mitad derecha el apilado, mismo estirado.

## Notas

- `siril-cli -s` resuelve la ruta del script desde la carpeta de trabajo (`-d`): usar rutas absolutas.
- Siril intenta instalar su módulo de Python al apilar y avisa si no puede; es inofensivo.
  En Android convendrá desactivarlo (revisar en la etapa C).
- La alineación detecta solo 14–17 estrellas por toma con este nivel de ruido y aun así es exacta.
- Esta misma prueba, con los mismos límites, se ejecutará con siril-cli en el S24 Ultra (bloque C7).
