# yyjson: JSON rápido (configuración y catálogos de Siril). Mismo commit que el submódulo
# siril/subprojects/yyjson, para no depender del respaldo cmake.subproject de Siril.
VERSION=0.10.0-9ddba00
GIT_URL=https://github.com/ibireme/yyjson
GIT_COMMIT=9ddba001a4ea88e93b46932e5c5b87b222e19a5f
GIT_REF=$GIT_COMMIT
BUILD=cmake
ARGS=(-DYYJSON_BUILD_TESTS=OFF -DYYJSON_BUILD_DOC=OFF -DYYJSON_BUILD_MISC=OFF)
# Longitud con strlen: la cifra fija (27) incluía el nulo final y yyjson_read fallaba; en
# Android la prueba solo se enlazaba y no se vio hasta ejecutarla en Node (W2).
TEST_C='#include <string.h>
#include <yyjson.h>
int main(void){ const char *j = "{\"objeto\":\"M42\",\"mag\":4.0}";
  yyjson_doc *d = yyjson_read(j, strlen(j), 0);
  if (!d) return 1; double m = yyjson_get_real(yyjson_obj_get(yyjson_doc_get_root(d), "mag"));
  yyjson_doc_free(d); return m == 4.0 ? 0 : 2; }'
