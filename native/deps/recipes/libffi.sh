# libffi: llamadas a funciones con firma decidida en ejecución. Requisito de gobject (glib).
VERSION=3.4.6
URL="https://github.com/libffi/libffi/releases/download/v$VERSION/libffi-$VERSION.tar.gz"
SHA256=b0dea9df23c863a7a50e825440f3ebffabd65df1497108e5d437747843895a4e
BUILD=autotools
ARGS=(--disable-docs --disable-multi-os-directory)
TEST_C='#include <ffi.h>
static int suma(int a, int b){ return a + b; }
int main(void){ ffi_cif c; ffi_type *t[2] = {&ffi_type_sint, &ffi_type_sint};
  int a = 2, b = 3; void *v[2] = {&a, &b}; ffi_arg r;
  if (ffi_prep_cif(&c, FFI_DEFAULT_ABI, 2, &ffi_type_sint, t) != FFI_OK) return 1;
  ffi_call(&c, FFI_FN(suma), &r, v); return (int)r == 5 ? 0 : 1; }'
