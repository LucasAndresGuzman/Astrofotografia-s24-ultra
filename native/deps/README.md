# Dependencias para Android (etapa B)

```bash
native/deps/build-deps.sh lcms2 libjpeg-turbo   # compila (y sus DEPENDS)
native/deps/build-deps.sh --list                # estado de cada receta
native/deps/build-deps.sh -f lcms2              # forzar recompilación
```

- `recipes/<nombre>.sh`: versión, URL, SHA-256, sistema (autotools / cmake / meson),
  dependencias y una prueba de enlace opcional. Formato completo en la cabecera de `build-deps.sh`.
- `patches/<nombre>/*.patch`: parches que se aplican al extraer.
- Se instala en `prefix/arm64-v8a/` como **bibliotecas estáticas con -fPIC**, que luego se
  enlazan dentro de un único `libsiril.so`.
- `cache/`, `src/` y `prefix/` no se suben a git; los registros quedan en `build/deps/arm64-v8a/`.
