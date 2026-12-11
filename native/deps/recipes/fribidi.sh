# FriBidi: texto bidireccional (requisito de pango).
VERSION=1.0.16
URL="https://github.com/fribidi/fribidi/releases/download/v$VERSION/fribidi-$VERSION.tar.xz"
# Sin firma publicada: suma fijada en la primera descarga (2026-12-11).
SHA256=1b1cde5b235d40479e91be2f0e88a309e3214c8ab470ec8a2744d82a5a9ea05c
BUILD=meson
ARGS=(-Ddocs=false -Dbin=false -Dtests=false)
TEST_C='#include <fribidi.h>
int main(void){ FriBidiChar s[3] = {0x41, 0x42, 0x43}; FriBidiCharType t[3];
  fribidi_get_bidi_types(s, 3, t); return t[0] == FRIBIDI_TYPE_LTR ? 0 : 1; }'
