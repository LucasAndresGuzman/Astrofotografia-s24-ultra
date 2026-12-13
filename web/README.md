# Interfaz web (etapa W)

Una sola interfaz HTML para la web y la app Android (decisión del 2026-12-12).

- `app/` — la interfaz: página de apilado (W10). `motor.js` decide de dónde sale el motor:
  Siril en wasm en el navegador o, en la app (etapa D), el motor nativo con la misma API.
- `motor/` — API JavaScript del motor (`siril.js`) y su Web Worker (W9). El motor compilado
  (`siril-motor.js` y `.wasm`) lo genera `tools/build-siril-web.sh` en `build/siril-web/`.
- `pruebas/` — páginas de prueba automáticas.
- `sw-aislamiento.js` — service worker para GitHub Pages (W12). Pages no deja poner las
  cabeceras COOP/COEP; este las añade y `app/aislamiento.js` lo registra y recarga una vez.
  Va en la raíz del sitio para cubrir `app/` y `motor/`.

Para abrirla en local (hacen falta las cabeceras COOP/COEP para los hilos de wasm):

```sh
tools/build-siril-web.sh
node tools/servidor-web.mjs /app/=web/app /motor/=web/motor:build/siril-web
# → http://127.0.0.1:8090/app/
```

Pruebas: `tools/test-siril-web.sh` (API, W9) y `tools/test-pagina-web.sh` (página, W10).
`SITIO=1 tools/test-pagina-web.sh` prueba el sitio publicable como en GitHub Pages (W12).

Publicación (W12): `tools/montar-web.sh` arma `build/sitio`. `.github/workflows/web.yml` lo
compila todo, lo prueba y lo publica en GitHub Pages si está activado con origen "GitHub
Actions". La página publicada está en `…/app/`.

Almacenamiento (W11b): la página trabaja en OPFS, el disco privado del navegador, y si no
está disponible, en memoria. `?almacenamiento=memoria|opfs` lo fuerza.
- En OPFS cada pestaña usa su carpeta `sesion-…`, marcada con un candado (Web Locks).
- Al arrancar se borran las carpetas de pestañas ya cerradas.
- Al terminar de apilar se borran los intermedios (`process/`).
