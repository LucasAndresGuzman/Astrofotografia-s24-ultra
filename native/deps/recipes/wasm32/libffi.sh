# Ajuste wasm32: libffi 3.4.6 (la de Android) tiene un puerto wasm32 que usa funciones
# internas de Emscripten ($generateFuncType, $uleb128Encode) que ya no existen en 7.0.5: el
# enlace falla. Desde 3.5 el puerto (src/wasm) genera esos módulos por su cuenta.
# Android se queda en 3.4.6 hasta que haga falta cambiarla.
VERSION=3.8.3
URL="https://github.com/libffi/libffi/releases/download/v$VERSION/libffi-$VERSION.tar.gz"
# Suma calculada al descargar (no se publica una oficial); etiqueta v3.8.3 = 0051b11c.
SHA256=ec4eced49619165c5a18a66b00a0a501250e74eb1b0e7b6547c8beabf95a98e2
