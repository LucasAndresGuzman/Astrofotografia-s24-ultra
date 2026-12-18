# G1 · Catálogos locales (G1a: descarga y verificación)

Plan: «Gestor de descarga por Wi‑Fi de catálogos para astrometría sin conexión».
Hecho cuando: «Catálogo descargado y verificado».

Decisión del 2026-12-18: la etapa G se hace antes que la F y en la web, porque E16 espera la
prueba del usuario y F necesita la app (Camera2, tras D).

## Qué catálogos

Siril usa en local dos familias de catálogos (`src/io/local_catalogues.c`):

- **Gaia DR3** en formato HEALPix de Siril. El astrométrico es de varios GB y se descarga
  con un script de Python desde Zenodo, que no es un servidor para un móvil ni para la nube.
- **Los cuatro de KStars**:

  | Archivo | Datos | Tamaño |
  |---|---|---|
  | `namedstars.dat` | estrellas con nombre (Hipparcos) | 57 KB |
  | `unnamedstars.dat` | el resto hasta magnitud 8 | 1,3 MB |
  | `deepstars.dat` | Tycho-2: 2,5 millones de estrellas hasta ~12 | 77 MB |
  | `USNO-NOMAD-1e8.dat` | NOMAD | 1,4 GB |

Para las fotos de un móvil, con campos de 10° a 70°, Tycho-2 sobra: Siril pide magnitudes
límite bajas en campos grandes. Las tres primeras ocupan 78 MB, que con gzip se quedan en 39 MB.

**Origen.** Los paquetes de Ubuntu 24.04 `kstars-data` (3.6.2) y `kstars-data-extra-tycho2`
(1.1r1) los traen tal cual, y archive.ubuntu.com se alcanza desde la nube y desde CI.

**Licencias.** Los archivos son GPL (KStars) y los datos, de dominio público (Hipparcos,
Tycho-2). `LICENCIAS.txt` junta `KStars_catalogues_LICENSES.txt` de Siril y los
`debian/copyright` de los dos paquetes.

## Parche 0014: NOMAD opcional

`local_kstars_available()` exigía los cuatro archivos. Sin NOMAD, Siril no usaba los otros
tres e iba a VizieR por internet: lo vimos con siril-cli, que dio «unable to retrieve the
remote catalogue». Y eso que `get_raw_stars_from_local_catalogues()` ya se saltaba NOMAD
para magnitudes límite por debajo de 12.

Con el parche:

- hacen falta los tres primeros;
- NOMAD se salta también si no está;
- con los cuatro, todo sigue igual.

Comprobado con siril-cli de Linux, con una imagen con WCS de 11° × 8° centrada en las
Pléyades:

- `conesearch 9`: 307 estrellas; la primera es Alcyone (RA 56,8711°, Dec 24,1052°, mag 2,88);
- `conesearch 13`: 3831 estrellas, sin NOMAD y sin conexión.

## Publicación: `tools/catalogos-web.sh`

1. Baja los dos .deb y los comprueba con SHA-256 fijos. Quedan en caché en
   `build/catalogos-cache`, y en CI con `actions/cache`.
2. Saca los `.dat`, que también se comprueban con SHA-256 fijos.
3. Los comprime con `gzip -9 -n`, que da siempre el mismo archivo.
4. Escribe `indice.json` con archivo, clave de Siril, tamaños y SHA-256 sin comprimir, y
   `LICENCIAS.txt`.

`montar-web.sh` lo llama, y el sitio los sirve en `catalogos/` (+38 MB).

## En la página: `catalogos.js` y `sha256.js`

- **`descargarCatalogos({almacen, base, pedir, alProgreso, senal})`**:
  - lee `indice.json` y pide cada `.gz`;
  - si llega en gzip (lo ve por los bytes `1f 8b`), lo descomprime con
    `DecompressionStream`; si el servidor ya lo descomprimió, lo toma tal cual;
  - calcula el SHA-256 trozo a trozo mientras llega (`crypto.subtle` solo resume buffers
    enteros);
  - comprueba tamaño y SHA-256, y guarda;
  - vuelve a leer lo guardado y lo comprueba (`verificarCatalogos`);
  - escribe la marca `catalogos/instalado.json`.
  - Si algo falla o se cancela, borra `catalogos/`: no quedan 77 MB a medias.
  - El progreso va en bytes comprimidos, los que pasan por la red.
- **`estadoCatalogos(almacen)`**:
  - instalados = hay marca y los tamaños coinciden;
  - motivo, si no lo están: `no` o `incompletos`.
- **`comandosCatalogos(marca)`**: `set core.catalogue_namedstars=/opfs/catalogos/namedstars.dat`, etc.
  Solo pasan claves `catalogue_[a-z0-9]+`.
- **`sha256.js`**: SHA-256 por trozos. En Node tarda 1,4 s para los 77 MB de Tycho-2.

Pruebas en `web/pruebas/catalogos.prueba.js` (5 casos, en Node y en Chromium):

- vectores conocidos, y trozos que parten los bloques de 64 bytes por cualquier sitio,
  frente a `crypto.subtle`;
- descarga correcta, con uno de los archivos ya descomprimido por el servidor;
- un archivo dañado, un 404 y un índice que no está;
- cancelar a medias;
- un archivo cortado (lo ve el estado) y un byte cambiado (lo ve la verificación).

## La prueba con el motor real: `tools/test-catalogos-web.sh`

En Chromium, contra el OPFS real:

| | |
|---|---|
| Descargar 38 MB, descomprimir y comprobar 75 MB | 6,0–6,6 s |
| Releer y comprobar lo guardado | 2,7 s |
| `conesearch 9` con el motor wasm | 1,4 s: **307 estrellas**, como siril-cli; la primera, Alcyone |
| Contraprueba: motor sin los `set` | error (busca en internet), ninguna estrella |

## Hallazgo: `getcwd()` en wasm pierde `/opfs`

`conesearch -out=estrellas.csv` falló al guardar: «Error opening file
“//sesion-…/estrellas.csv”». Siril abre el CSV con GIO. GIO completa las rutas relativas con
`getcwd()`, y en WasmFS, dentro del punto de montaje de OPFS, devuelve `//sesion-…` en vez de
`/opfs/sesion-…`.

- Lo que Siril abre con `fopen` y rutas relativas funciona, que es lo que usan procesar y
  exportar.
- Con GIO y una ruta relativa, no.
- En la prueba se usa la ruta absoluta (`motor.carpeta`).
- Hay que tenerlo en cuenta en G2 (astrometría): darle a Siril rutas absolutas o
  arreglarlo en el puente.

## Falta (G1b)

La tarjeta **Catálogos de estrellas** en Ajustes:

- estado y tamaño;
- descargar, con aviso si la conexión no es Wi‑Fi (`navigator.connection.type` en
  Chrome Android) y comprobación de espacio;
- progreso y cancelar;
- comprobar y borrar;
- capturas en los dos temas, y los textos en inglés.
