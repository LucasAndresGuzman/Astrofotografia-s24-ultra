# Repite la comprobación de OpenCV de siril/meson.build (líneas ~320-329) contra el prefijo
# Android y enlaza un programa que usa lo mismo que el registro de Siril.
project('prueba-opencv', 'cpp', default_options: ['cpp_std=c++17'])
cpp = meson.get_compiler('cpp')
opencv_dep = dependency('opencv5', version : '>= 5.0.0', required : false)
if not opencv_dep.found()
  opencv_dep = dependency('opencv4', version : '>= 4.2.0', required : true)
endif
opencv_calib_module = opencv_dep.version().version_compare('>= 5.0.0') ? 'HAVE_OPENCV_GEOMETRY' : 'HAVE_OPENCV_CALIB3D'
opencv_symbols = ['HAVE_OPENCV_CORE', 'HAVE_OPENCV_IMGPROC', opencv_calib_module, 'HAVE_OPENCV_STITCHING']
foreach s : opencv_symbols
  cpp.has_header_symbol('opencv2/opencv_modules.hpp', s, dependencies: [opencv_dep], required : true)
endforeach
executable('prueba-opencv', 'prueba.cpp', dependencies: opencv_dep)
