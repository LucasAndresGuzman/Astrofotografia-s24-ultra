# G3 · Color fotométrico

Objetivo del plan: PCC y SPCC desde la app. Hecho cuando: mismo resultado que siril-cli.

## Qué hace cada una

- **PCC** (`pcc`, corrección fotométrica de color): con la foto resuelta (G2), Siril hace
  fotometría de apertura de las estrellas del catálogo en los tres canales. A cada estrella le
  calcula el color que debería tener: temperatura de cuerpo negro por su índice B−V (fórmula
  de Ballesteros), cromaticidad por las curvas de Kim, y de XYZ a sRGB lineal. De ahí saca un
  factor por canal (media robusta de color esperado / flujo medido) y deja el fondo neutro.
  Sin conexión usa el catálogo local de KStars: Tycho-2 trae B y V. Son los mismos tres
  archivos de G1 (78 MB). NOMAD no hace falta (parche 0014).
- **SPCC** (espectrofotométrica): en vez de B−V usa el espectro de cada estrella (Gaia DR3 XP)
  y las curvas del sensor y de los filtros. Necesita dos cosas:
  - la base `siril-spcc-database` (GitLab, 13 MB, GPL-3; 274 JSON). Tiene un sensor
    «Samsung ISOCELL» (curvas R, G y B de un artículo de 2019, calidad 3), la familia de los
    sensores de móviles Samsung;
  - el catálogo Gaia DR3 *xp_sampled* de Siril, en trozos `siril_cat*_healpix*_xpsamp_*.dat`.
    Está publicado en Zenodo (record 17988559), que el proxy de este entorno no deja
    descargar. Sin conexión, Siril solo lo busca en local (`core.catalogue_gaia_photo`).

## G3a: PCC en el motor wasm

### La foto de prueba: `tools/cielo-real.py --color`

Hace falta una foto en color con estrellas de colores de verdad y un tinte conocido. Las
estrellas de `conesearch` traen `mag` (V) y `bmag` (B). Cada una se pinta con el color del
modelo de Siril, el de `photometric_cc.c` copiado a Python. Después, la imagen entera, fondo
incluido, se multiplica por las ganancias R, G y B. Si PCC funciona, sus factores normalizados
tienen que ser 1/ganancia.

Una primera versión con un cuerpo negro integrado en tres bandas «de sensor» daba
1 / 0,714 / 0,484 en vez de 1 / 0,8 / 0,571. La diferencia era el modelo, no Siril: PCC llama
blanco a lo que es blanco en sRGB (unos 6500 K), no al Sol.

### Resultado

`tools/test-color-web.sh`: tele 5× en Orión (2000 × 1500, 32″/px, 2506 estrellas hasta la
magnitud 10, con distorsión), tinte 0,8 / 1 / 1,4.

| | Factores R / G / B | Fondo R / G / B | Estrellas | Tiempo |
|---|---|---|---|---|
| Esperado (1/ganancia) | 1 / 0,800 / 0,571 | | | |
| Motor wasm | 1 / 0,790 / 0,558 | 0,0233785 / 0,0242786 / 0,0249625 | 1628 | 4,1 s |
| siril-cli | 1 / 0,790 / 0,558 | 0,0233785 / 0,0242786 / 0,0249625 | 1628 | 3 s |

- Error de 2,3 % como máximo frente a la verdad, por la fotometría de estrellas saturadas y
  del ruido.
- La imagen corregida del motor wasm es idéntica píxel a píxel a la de siril-cli (diferencia
  máxima 0).
- Siril avisa «imprecise solution» porque compara la desviación de los cocientes sin
  normalizar con 0,1. Con estrellas de brillos muy distintos siempre sale: no es un fallo.

En CI, el trabajo web ya compila siril-cli, así que la comparación se hace de verdad. Sin
siril-cli, la prueba compara con `tools/referencia-pcc.json`.

`web/app/color.js`: `leerPcc(lineas)` da los factores, el fondo, las estrellas y un aviso si
fueron menos de 20. Si falla, da el error de Siril: sin astrometría, monocroma o sin
estrellas. 2 pruebas unitarias × 2.

### Ojo con las fotos JPEG

PCC tiene sentido sobre datos lineales. Las tomas en DNG lo son. Los JPEG del móvil ya vienen
con balance de blancos y curva gamma: PCC corrige el tinte, pero sobre una respuesta no lineal.
Siril avisa si el perfil de color de la imagen no es lineal.

## Pendiente
- G3b: PCC en la interfaz. Necesita la foto con WCS: o se guarda la resuelta de G2, o se
  vuelve a resolver con el centro ya conocido (menos de 1 s en la prueba). Luego se carga
  desde Editar.
- SPCC: hace falta poder bajar el catálogo de Gaia de Zenodo (ver cuánto pesa y si se puede
  publicar con el sitio un subconjunto) y la base de sensores de GitLab. Entonces, la misma
  comparación con siril-cli con el sensor «Samsung ISOCELL».
