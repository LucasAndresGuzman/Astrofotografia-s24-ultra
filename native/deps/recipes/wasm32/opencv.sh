# Ajuste wasm32 de OpenCV: los mismos módulos que en Android, con las opciones del script
# oficial de OpenCV para Emscripten (platforms/js/build_js.py) en lugar de las de Android.
ARGS=(
  -DBUILD_LIST=core,imgproc,features2d,flann,calib3d,stitching
  -DBUILD_TESTS=OFF -DBUILD_PERF_TESTS=OFF -DBUILD_EXAMPLES=OFF -DBUILD_DOCS=OFF
  -DBUILD_opencv_apps=OFF -DBUILD_opencv_js=OFF -DBUILD_JAVA=OFF -DBUILD_PACKAGE=OFF
  -DBUILD_opencv_python2=OFF -DBUILD_opencv_python3=OFF
  -DWITH_IPP=OFF -DWITH_ITT=OFF -DWITH_KLEIDICV=OFF -DWITH_ADE=OFF -DWITH_PROTOBUF=OFF
  -DWITH_OPENCL=OFF -DWITH_EIGEN=OFF -DWITH_LAPACK=OFF -DWITH_FFMPEG=OFF -DWITH_GSTREAMER=OFF
  -DWITH_PNG=OFF -DWITH_JPEG=OFF -DWITH_TIFF=OFF -DWITH_WEBP=OFF -DWITH_OPENJPEG=OFF
  -DWITH_JASPER=OFF -DWITH_OPENEXR=OFF -DWITH_AVIF=OFF -DWITH_TBB=OFF -DWITH_QUIRC=OFF
  -DWITH_GTK=OFF -DWITH_V4L=OFF -DWITH_1394=OFF -DWITH_VTK=OFF -DWITH_OPENGL=OFF
  # Como build_js.py: sin despacho por CPU y sin PIC (no hay bibliotecas dinámicas)
  -DCPU_BASELINE= -DCPU_DISPATCH= -DENABLE_PIC=FALSE -DCV_TRACE=OFF
  # SIMD de WebAssembly con los intrínsecos de OpenCV (intrin_wasm.hpp), hilos POSIX
  -DCV_ENABLE_INTRINSICS=ON -DWITH_PTHREADS_PF=ON -DWITH_OPENMP=OFF
  # zlib del prefijo (receta zlib), no la copia de OpenCV
  -DBUILD_ZLIB=OFF
  -DOPENCV_LIB_INSTALL_PATH=lib -DOPENCV_LIB_ARCHIVE_INSTALL_PATH=lib
  -DOPENCV_3P_LIB_INSTALL_PATH=lib/opencv4/3rdparty
  -DOPENCV_INCLUDE_INSTALL_PATH=include/opencv4
  -DOPENCV_CONFIG_INSTALL_PATH=lib/cmake/opencv4
  -DOPENCV_OTHER_INSTALL_PATH=share/opencv4
  -DOPENCV_GENERATE_PKGCONFIG=ON
)
CFLAGS_EXTRA="-msimd128"

# .pc propio, igual que en Android pero sin Carotene, cpufeatures, libc++ estático ni liblog
# (em++ añade libc++ al enlazar).
recipe_post() {
  cat > "$PREFIX/lib/pkgconfig/opencv4.pc" <<PC
prefix=$PREFIX
libdir=\${prefix}/lib
includedir=\${prefix}/include/opencv4

Name: OpenCV
Description: OpenCV $VERSION para wasm32 (core, imgproc, features2d, flann, calib3d, stitching)
Version: $VERSION
Requires.private: zlib
Libs: -L\${libdir} -lopencv_stitching -lopencv_calib3d -lopencv_features2d -lopencv_flann -lopencv_imgproc -lopencv_core
Libs.private: -lm
Cflags: -I\${includedir}
PC
}
