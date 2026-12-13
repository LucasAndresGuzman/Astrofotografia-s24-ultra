# Ajuste wasm32 de cairo: la prueba escribe de verdad el PNG y el SVG (NODERAWFS da acceso a
# los archivos de la máquina) y se comprueba que el PNG es el que se dibujó.
TEST_LIBS="-sNODERAWFS=1"
recipe_test_run() {
  rm -f salida.png salida.svg
  node "$1" salida.png salida.svg &&
  python3 -I "$ROOT/tools/comprueba-png.py" salida.png --tam 320x200 --pixel 50,50=ffffff &&
  grep -q '<svg' salida.svg
}
