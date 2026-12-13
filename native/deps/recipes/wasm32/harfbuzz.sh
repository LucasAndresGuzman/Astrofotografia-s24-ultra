# Ajuste wasm32 de HarfBuzz: la prueba es C y se enlaza con emcc, así que se nombra el
# runtime C++ de Emscripten (libc++) en lugar del del NDK.
TEST_LIBS="-lc++ -lc++abi"
