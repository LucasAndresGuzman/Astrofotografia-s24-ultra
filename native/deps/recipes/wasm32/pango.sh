# Ajuste wasm32 de pango. La prueba dibuja texto con una fuente de verdad: una configuración
# de fontconfig propia (fuentes-prueba.conf) que apunta a una carpeta con una sola fuente
# libre, para que el resultado no dependa de las fuentes de la máquina. FONTCONFIG_FILE
# llega al programa gracias a entorno-node.js (Emscripten no pasa process.env por su cuenta).
TEST_LIBS="-sNODERAWFS=1 -lc++ -lc++abi -sEXPORTED_RUNTIME_METHODS=ENV
           --pre-js $ROOT/native/deps/tests/entorno-node.js"
recipe_test_run() {
  local fuente
  fuente="$(python3 -I "$ROOT/tools/fuente-prueba.py")" || return 1
  rm -rf fuentes cache-fc salida.png && mkdir -p fuentes && cp "$fuente" fuentes/
  cat > fuentes-prueba.conf <<CONF
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>$PWD/fuentes</dir>
  <cachedir>$PWD/cache-fc</cachedir>
</fontconfig>
CONF
  FONTCONFIG_FILE="$PWD/fuentes-prueba.conf" node "$1" salida.png &&
  python3 -I "$ROOT/tools/comprueba-png.py" salida.png --tam 400x80 --tinta 200
}
