# Ajuste wasm32 de pixman: sin rutas de ensamblador (NEON, SSE, MMX...). pixman no trae
# rutas SIMD para wasm; usa las genéricas en C, que clang autovectoriza con -msimd128.
ARGS=(-Dloongson-mmi=disabled -Dmmx=disabled -Dsse2=disabled -Dssse3=disabled -Dvmx=disabled
      -Darm-simd=disabled -Dneon=disabled -Da64-neon=disabled -Dmips-dspr2=disabled
      -Drvv=disabled -Dgnu-inline-asm=disabled -Dopenmp=disabled
      -Dtests=disabled -Ddemos=disabled -Dgtk=disabled -Dlibpng=disabled)
