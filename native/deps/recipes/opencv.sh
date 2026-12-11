# OpenCV 4: alineación (homografías, RANSAC), transformaciones y stitching en Siril.
# Se compila desde el código fuente SOLO con los módulos que Siril usa, en lugar del SDK
# oficial para Android: el SDK trae sus propias libjpeg/libpng (chocarían con las del prefijo
# al enlazar todo en libsiril.so), Java y muchos módulos inútiles aquí (~250 MB).
# imgcodecs solo aparece en siril/src/tests, así que no se compila.
VERSION=4.11.0
GIT_URL=https://github.com/opencv/opencv
GIT_REF=$VERSION
GIT_COMMIT=31b0eeea0b44b370fd0712312df4214d4ae1b158
BUILD=cmake
ARGS=(
  # Módulos que Siril comprueba (core, imgproc, calib3d, stitching) y sus dependencias.
  -DBUILD_LIST=core,imgproc,features2d,flann,calib3d,stitching
  -DANDROID_STL=c++_static
  -DBUILD_ANDROID_PROJECTS=OFF -DBUILD_ANDROID_EXAMPLES=OFF -DBUILD_JAVA=OFF
  -DBUILD_TESTS=OFF -DBUILD_PERF_TESTS=OFF -DBUILD_EXAMPLES=OFF -DBUILD_DOCS=OFF
  -DBUILD_opencv_apps=OFF
  # Nada que descargue durante la compilación (la red del entorno lo bloquearía).
  -DWITH_IPP=OFF -DWITH_ITT=OFF -DWITH_KLEIDICV=OFF -DWITH_ADE=OFF -DWITH_PROTOBUF=OFF
  -DWITH_OPENCL=OFF -DWITH_EIGEN=OFF -DWITH_LAPACK=OFF -DWITH_FFMPEG=OFF -DWITH_GSTREAMER=OFF
  -DWITH_PNG=OFF -DWITH_JPEG=OFF -DWITH_TIFF=OFF -DWITH_WEBP=OFF -DWITH_OPENJPEG=OFF
  -DWITH_JASPER=OFF -DWITH_OPENEXR=OFF -DWITH_AVIF=OFF
  # NEON: intrínsecos de OpenCV + Carotene (HAL para ARM incluido en el código fuente).
  -DCV_ENABLE_INTRINSICS=ON -DWITH_CAROTENE=ON
  # zlib de Android; hilos POSIX como motor paralelo.
  -DBUILD_ZLIB=OFF -DWITH_PTHREADS_PF=ON -DWITH_OPENMP=OFF
  # Disposición estándar (include/opencv4, lib) en vez de la de SDK Android (sdk/native/...).
  -DOPENCV_LIB_INSTALL_PATH=lib -DOPENCV_LIB_ARCHIVE_INSTALL_PATH=lib
  -DOPENCV_3P_LIB_INSTALL_PATH=lib/opencv4/3rdparty
  -DOPENCV_INCLUDE_INSTALL_PATH=include/opencv4
  -DOPENCV_CONFIG_INSTALL_PATH=lib/cmake/opencv4
  -DOPENCV_OTHER_INSTALL_PATH=share/opencv4
  -DOPENCV_GENERATE_PKGCONFIG=ON
)

# En Android, OpenCV no genera .pc (OpenCVGenPkgconfig.cmake solo lo hace en UNIX no Android)
# y Siril busca dependency('opencv4') con pkg-config: se escribe uno con el mismo orden de
# enlace que exporta CMake (OpenCVModules.cmake) más el runtime C++ estático del NDK.
recipe_post() {
  cat > "$PREFIX/lib/pkgconfig/opencv4.pc" <<PC
prefix=$PREFIX
libdir=\${prefix}/lib
includedir=\${prefix}/include/opencv4
libdir3p=\${libdir}/opencv4/3rdparty

Name: OpenCV
Description: OpenCV $VERSION para Android (core, imgproc, features2d, flann, calib3d, stitching)
Version: $VERSION
Requires.private: zlib
Libs: -L\${libdir} -lopencv_stitching -lopencv_calib3d -lopencv_features2d -lopencv_flann -lopencv_imgproc -lopencv_core -L\${libdir3p} -ltegra_hal -lcpufeatures -lc++_static -lc++abi
Libs.private: -llog -ldl -lm
Cflags: -I\${includedir}
PC
}
