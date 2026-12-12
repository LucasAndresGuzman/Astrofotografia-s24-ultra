project('cross-test-wasm', 'c', 'cpp', default_options: ['c_std=c11', 'cpp_std=c++17'])
m = meson.get_compiler('c').find_library('m', required: false)
hola = executable('hola', 'hola.c', 'hola.cpp', dependencies: m, name_suffix: 'js')
test('hola', hola)
