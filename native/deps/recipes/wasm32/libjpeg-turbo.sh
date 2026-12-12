# Ajuste wasm32: sin SIMD (con WITH_SIMD=ON elegía el código x86 MMX/AVX2, que no existe en
# WebAssembly). Herramientas fuera: solo hace falta la biblioteca.
ARGS+=(-DWITH_SIMD=OFF)
