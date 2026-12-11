# GNU Scientific Library: estadística, ajustes e interpolación en Siril.
VERSION=2.8
URL="https://ftp.gnu.org/gnu/gsl/gsl-$VERSION.tar.gz"
# Firma GPG (gsl-2.8.tar.gz.sig) verificada con gnu-keyring.gpg: Patrick Alken,
# clave RSA 245FB74BAE05B3E9. La suma fija ese archivo verificado.
SHA256=6a99eeed15632c6354895b1dd542ed5a855c0f15d9ad1326c6fe2b2c9e423190
BUILD=autotools
TEST_C='#include <gsl/gsl_statistics_double.h>
#include <gsl/gsl_sort.h>
#include <gsl/gsl_fit.h>
int main(void){ double x[5] = {1,2,3,4,5}, y[5] = {2.1,3.9,6.2,7.8,10.1};
  double c0, c1, c00, c01, c11, ss;
  gsl_fit_linear(x, 1, y, 1, 5, &c0, &c1, &c00, &c01, &c11, &ss);
  gsl_sort(y, 1, 5);
  double m = gsl_stats_median_from_sorted_data(y, 1, 5);
  return (c1 > 1.9 && c1 < 2.1 && m > 6 && m < 6.3) ? 0 : 1; }'
