# Ajuste wasm32 de fontconfig. En el navegador no hay fuentes del sistema: la página copiará
# al sistema de archivos virtual una fuente libre en /fuentes y la caché irá a /tmp (W9).
# La configuración se indica en tiempo de ejecución con FONTCONFIG_FILE.
ARGS=(-Ddefault-fonts-dirs=/fuentes -Dadditional-fonts-dirs=no -Dcache-dir=/tmp/fontconfig
      -Dcache-build=disabled -Dtools=disabled -Dtests=disabled -Ddoc=disabled -Dnls=disabled
      -Diconv=disabled)
