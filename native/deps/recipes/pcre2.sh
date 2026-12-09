# PCRE2: expresiones regulares. glib la exige (GRegex). Solo la variante de 8 bits.
VERSION=10.44
URL="https://github.com/PCRE2Project/pcre2/releases/download/pcre2-$VERSION/pcre2-$VERSION.tar.bz2"
SHA256=d34f02e113cf7193a1ebf2770d3ac527088d485d4e047ed10e5d217c6ef5de96
BUILD=autotools
# Sin JIT: GRegex no es crítico para Siril y evita memoria ejecutable en Android.
ARGS=(--enable-pcre2-8 --disable-pcre2-16 --disable-pcre2-32 --disable-jit
      --disable-pcre2grep-libz --disable-pcre2grep-libbz2 --disable-pcre2test-libreadline)
TEST_PKG=libpcre2-8
TEST_C='#define PCRE2_CODE_UNIT_WIDTH 8
#include <pcre2.h>
int main(void){ int e; PCRE2_SIZE o;
  pcre2_code *re = pcre2_compile((PCRE2_SPTR)"M[0-9]+", PCRE2_ZERO_TERMINATED, 0, &e, &o, NULL);
  if (!re) return 1; pcre2_code_free(re); return 0; }'
