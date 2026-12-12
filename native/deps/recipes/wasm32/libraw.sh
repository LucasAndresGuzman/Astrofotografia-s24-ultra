# Ajuste wasm32 de LibRaw.
# libraw.pc pide -lstdc++, que no existe en Emscripten: el runtime C++ es libc++, y em++ lo
# añade solo (Siril enlaza con em++). No se pone -lc++ en el .pc: con emcc a -O0 (las
# comprobaciones de Meson) elige una variante de depuración que no enlaza.
recipe_post() {
  local pc="$PREFIX/lib/pkgconfig/libraw.pc"
  sed -i -e 's/^Libs: \(.*\) -lstdc++$/Libs: \1/' \
         -e 's/^Libs.private: \(.*\)$/Libs.private: \1 -lz -lm/' \
         -e 's/^Requires: lcms2$/Requires: lcms2 zlib/' "$pc"
  ! grep -q -- '-lstdc++' "$pc" || { echo "libraw.pc: no se pudo ajustar Libs"; return 1; }
}
# La prueba lee de verdad un DNG: NODERAWFS da al programa acceso a los archivos de la máquina.
# Se genera el DNG sintético de B7 y se compara todo lo leído con lo esperado.
# La prueba es C y se enlaza con emcc: ahí sí hay que nombrar el runtime C++.
TEST_LIBS="-sNODERAWFS=1 -lc++ -lc++abi"
recipe_test_run() {
  python3 -I "$ROOT/tools/make-dng.py" prueba.dng --json esperado.json >/dev/null &&
  node "$1" prueba.dng > leido.json &&
  python3 -I "$ROOT/tools/compara-libraw.py" esperado.json leido.json
}
