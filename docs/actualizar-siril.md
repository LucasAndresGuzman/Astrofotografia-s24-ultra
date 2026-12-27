# Traer cambios nuevos de Siril

Siril vive en el submódulo `siril/`, sin tocar, y nuestros cambios son los parches numerados de
`native/patches/`. Actualizar es mover el submódulo y conseguir que los parches encajen en el código nuevo.

```sh
tools/actualizar-siril.sh            # master; o una rama, una etiqueta o un commit entero
```

Trabaja en `build/actualizar-siril/mezcla`, un repositorio aparte donde cada parche es un commit. Los pasa a la
versión nueva con la mezcla a tres bandas de git, que encaja la mayoría sola. **Hasta `--aplicar` no cambia
nada del proyecto**; para dejarlo, basta con no seguir.

## Si hay un conflicto

Se para y dice el parche y los archivos. En `build/actualizar-siril/mezcla`:

- **Siril ya lo arregló:** `git checkout HEAD -- ARCHIVOS`. El parche queda vacío y se quita solo.
- **Sigue haciendo falta:** corregir el archivo, quitar las marcas `<<<<<<<` y `git add`.

Y después `tools/actualizar-siril.sh --seguir`. Cuando ya encajan todos:

```sh
tools/actualizar-siril.sh --quitar 0011-….patch   # uno que encaja pero ya no hace falta
tools/actualizar-siril.sh --aplicar               # escribe los parches y mueve siril/
```

`--aplicar` comprueba antes que los parches nuevos, aplicados como al compilar, dan exactamente la mezcla.

## Después

1. **Mirar qué cambió en los comandos que usa la app**, que es lo que las mezclas no ven. Con el código ya
   compilado, `python3 -I tools/comandos-siril.py` rehace la lista de la consola, y
   `git diff web/app/comandos-siril.js` enseña cada opción nueva o distinta. Si cambian los mensajes que lee la
   app (`leerPsf()`, `leerAplicada()`…), fallan las pruebas con el motor real.
2. **Compilar:** `tools/build-siril-linux.sh`, `tools/build-siril-wasm.sh` y `tools/build-siril-web.sh`.
3. **Probar:** `tools/run-reference.sh`, `tools/test-proyectos.sh` (también mira las licencias) y las
   `tools/test-*-web.sh`. La integración continua las corre todas antes de publicar.
4. **Comparar tiempos, no solo resultados**, con el motor web de antes: `tools/test-velocidad-web.sh`, sola en la
   máquina, y mirar que alinear y apilar no empeoren. En I4, alinear tardaba el doble y el resultado era idéntico.
5. Poner al día la tabla de [native/patches/README.md](../native/patches/README.md).

Si algo sale mal ya aplicado: `git checkout -- native/patches && git submodule update siril`.

## Publicar una versión

Con una etiqueta `v*` (`git tag v0.1.0 && git push origin v0.1.0`), la integración continua hace las mismas
pruebas y guarda el sitio en un `.zip`, con su suma SHA-256 y un LEEME, como artefacto `publicacion` de esa
ejecución. La página pública no cambia: sale siempre de `main`. A mano: `tools/montar-web.sh` y
`tools/empaquetar-web.sh v0.1.0`. El APK se añadirá con I1.
