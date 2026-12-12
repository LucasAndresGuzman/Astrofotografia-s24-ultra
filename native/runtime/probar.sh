# probar.sh — pruebas de siril-cli en el teléfono (C4/C5).
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Uso, desde la carpeta del paquete (adb shell o Termux):
#   sh probar.sh [--conservar]
# --conservar  no borra las 20 tomas ni la secuencia al terminar (~700 MB).
#
# Hace cuatro pruebas y deja un informe en datos/informe/ (resumen.txt y registros de Siril):
#   1. entorno    RAW -> FITS/TIFF/PNG/JPEG y catsearch con el catálogo del paquete
#   2. apilado    genera 20 tomas sintéticas, las alinea y apila (pipeline de referencia de A4)
#                 y comprueba alineación y reducción de ruido con los mismos límites que en Linux
#   3. funciones  FFTW, ondículas, OpenCV, GSL y un gráfico con cairo/pango/fontconfig
#   4. tubería    modo -p: comandos por tuberías en $TMPDIR, como lo usará la app
# Termina con código 0 si todo sale bien.

case "$0" in
	*/*) PKG=$(cd "${0%/*}" && pwd) ;;
	*) PKG=$(pwd) ;;
esac
CONSERVAR=0
[ "$1" = "--conservar" ] && CONSERVAR=1

SIRIL_PKG=$PKG
SIRIL_DATA=$PKG/datos
. "$PKG/siril-env.sh"

R=$SIRIL_DATA/pruebas          # carpeta de trabajo (grande)
INF=$SIRIL_DATA/informe        # informe pequeño para devolver
rm -rf "$R" "$INF"
mkdir -p "$R" "$INF"
RES=$INF/resumen.txt
: >"$RES"
fallos=0
oks=0

say() { echo "$*"; echo "$*" >>"$RES"; }
ok() { say "OK    $*"; oks=$((oks + 1)); }
ko() { say "FALLO $*"; fallos=$((fallos + 1)); }
tiene() { command -v "$1" >/dev/null 2>&1; }

# siril-cli con PATH mínimo: así no encuentra un python3 de Termux e intenta montar un venv.
siril() { # siril CARPETA SCRIPT  -> CARPETA/siril.log, devuelve el código de salida
	(cd "$1" && PATH="$SIRIL_PKG/usr/bin" siril-cli -d "$1" -s "$2") >"$1/siril.log" 2>&1
}
segundos() { date +%s; }

say "== Siril en Android: pruebas del paquete (C4)"
say "fecha: $(date '+%Y-%m-%d %H:%M:%S')"
if tiene getprop; then
	say "equipo: $(getprop ro.product.manufacturer) $(getprop ro.product.model) ($(getprop ro.product.device)), Android $(getprop ro.build.version.release) (API $(getprop ro.build.version.sdk))"
	say "soc: $(getprop ro.soc.model) · página: $(getconf PAGESIZE 2>/dev/null || echo ?)"
fi
say "arquitectura: $(uname -m) · núcleos: $(nproc 2>/dev/null || echo ?) · shell: ${KSH_VERSION:-${BASH_VERSION:-sh}}"
say "memoria: $(grep -E '^(MemTotal|MemAvailable)' /proc/meminfo | tr -s ' ' | tr '\n' ' ')"
say "espacio libre en datos: $(df -h "$SIRIL_DATA" 2>/dev/null | tail -1 | tr -s ' ' | cut -d' ' -f4)"
v=$(PATH="$SIRIL_PKG/usr/bin" siril-cli --version 2>&1 | head -1)
if [ -n "$v" ]; then ok "siril-cli arranca: $v"; else ko "siril-cli no arranca"; fi
say ""

# ------------------------------------------------------------------ 1. entorno
say "== 1. entorno (formatos y datos del paquete)"
D=$R/entorno
mkdir -p "$D"
cp "$PKG/pruebas/entorno.ssf" "$PKG/pruebas/prueba.dng" "$PKG/pruebas/wcs.fit" "$D/"
t0=$(segundos)
if siril "$D" entorno.ssf; then ok "script terminado ($(($(segundos) - t0)) s)"; else ko "siril-cli terminó con error (ver entorno.log)"; fi
for f in resultado.fit resultado.tif resultado.png resultado.jpg; do
	if [ -s "$D/$f" ]; then ok "generado $f"; else ko "no se generó $f"; fi
done
if grep -q "was found in the Messier catalogue" "$D/siril.log"; then
	ok "catsearch M42 con el catálogo del paquete (APPDIR)"
else
	ko "catsearch no encontró M42 en el catálogo local"
fi
if ls "$XDG_CONFIG_HOME"/siril/config*.ini >/dev/null 2>&1; then ok "configuración en datos/config/siril"; else ko "no se guardó la configuración"; fi
p=$(grep -o 'using [0-9]* logical' "$D/siril.log" | head -1)
if [ -n "$p" ]; then ok "OpenMP: $p processors"; else ko "OpenMP no aparece en el registro"; fi
cp "$D/siril.log" "$INF/entorno.log"
say ""

# ------------------------------------------------------------------ 2. apilado
say "== 2. apilado (20 tomas sintéticas, pipeline de referencia)"
D=$R/apilado
mkdir -p "$D/lights"
cp "$PKG/pruebas/apilado.ssf" "$D/"
t0=$(segundos)
if "$PKG/usr/bin/generar-tomas" "$PKG/pruebas/escena.txt" "$D/lights" >"$INF/generar-tomas.log" 2>&1; then
	ok "20 tomas generadas ($(($(segundos) - t0)) s)"
else
	ko "generar-tomas falló (ver generar-tomas.log)"
fi
t0=$(segundos)
if siril "$D" apilado.ssf; then ok "alineado y apilado ($(($(segundos) - t0)) s)"; else ko "siril-cli terminó con error (ver apilado.log)"; fi
cp "$D/siril.log" "$INF/apilado.log"
[ -f "$D/process/light_.seq" ] && cp "$D/process/light_.seq" "$INF/"
if grep -q "Total: 0 failed, 20 registered" "$D/siril.log"; then ok "20 de 20 tomas alineadas"; else ko "no se alinearon las 20 tomas"; fi
if [ -s "$D/result.fit" ]; then ok "generado result.fit"; else ko "no se generó result.fit"; fi
if tiene awk; then
	# Ruido de fondo (canal 0, valor normalizado). stack ya mide el del resultado, así que se
	# toman las dos últimas líneas: la de la toma 1 y la del apilado.
	# Límite como "improvement" de data/reference/limits.json (>= 5).
	grep 'Background noise value (channel: #0)' "$D/siril.log" | sed 's/.*(\([^)]*\)).*/\1/' | tail -n 2 >"$R/ruido.txt"
	r=$(awk 'NR==1{a=$1} NR==2{b=$1} END{if (NR==2 && b>0) printf "%.2f", a/b}' "$R/ruido.txt")
	if [ -n "$r" ] && awk -v r="$r" 'BEGIN{exit !(r >= 5.0)}'; then
		ok "el apilado reduce el ruido de fondo x$r (límite >= 5)"
	else
		ko "reducción de ruido insuficiente o no medida: x${r:-?} (límite >= 5)"
	fi
	# Alineación: matrices H del .seq frente a los movimientos reales (como regcheck de testdata.py)
	if [ -f "$D/process/light_.seq" ]; then
		m=$(awk -v W=1200 -v H=800 '
			FNR == NR { if ($0 !~ /^#/) { dx[n] = $1; dy[n] = $2; rot[n] = $3; n++ }; next }
			/^R/ {
				for (i = 1; i <= NF; i++) if ($i == "H") break
				a = $(i+1); b = $(i+2); tx = $(i+3); c = $(i+4); d = $(i+5); ty = $(i+6)
				cx = W / 2; cy = H / 2; yc = H - 1 - cy
				r = atan2(c, a) * 180 / 3.141592653589793
				dxs = tx - cx + (a * cx + b * yc); dys = ty - yc + (c * cx + d * yc)
				er = -r - rot[k]; if (er < 0) er = -er
				ex = dxs - dx[k]; ey = -dys - dy[k]; et = sqrt(ex * ex + ey * ey)
				if (er > mr) mr = er; if (et > mt) mt = et; k++
			}
			END { printf "%d %.4f %.3f", k, mr, mt }' "$PKG/pruebas/movimientos.txt" "$D/process/light_.seq")
		set -- $m
		if [ "$1" = 20 ] && awk -v r="$2" -v t="$3" 'BEGIN{exit !(r <= 0.05 && t <= 0.5)}'; then
			ok "alineación: error máximo de giro $2° (<= 0.05), de desplazamiento $3 px (<= 0.5)"
		else
			ko "alineación fuera de límites: $1 tomas, giro $2° (<= 0.05), desplazamiento $3 px (<= 0.5)"
		fi
	fi
else
	say "AVISO no hay awk: no se comparan ruido ni alineación (se guardan los registros)"
fi
say ""

# ------------------------------------------------------------------ 3. funciones
say "== 3. funciones (FFTW, ondículas, OpenCV, GSL, cairo/pango/fontconfig)"
D=$R/funciones
mkdir -p "$D"
cp "$PKG/pruebas/funciones.ssf" "$D/"
if [ -s "$R/apilado/result.fit" ]; then
	cp "$R/apilado/result.fit" "$D/entrada.fit"
	t0=$(segundos)
	if siril "$D" funciones.ssf; then ok "script terminado ($(($(segundos) - t0)) s)"; else ko "siril-cli terminó con error (ver funciones.log)"; fi
	for f in modulo.fit fase.fit perfil.png funciones.tif; do
		if [ -s "$D/$f" ]; then ok "generado $f"; else ko "no se generó $f"; fi
	done
	# Siril sigue el script aunque falle un comando: comprobar el mensaje de éxito de cada uno
	# (así se vio en C4b que wavelet/wrecons fallaban con rutas temporales largas).
	for m in "Wavelet decomposition computed" "Wavelet reconstruction succeeded" \
		"Rotation succeeded" "Resample succeeded" "Background extraction succeeded" \
		"Unsharp mask succeeded" "perfil.png has been saved"; do
		if grep -q "$m" "$D/siril.log"; then ok "$m"; else ko "falta en el registro: $m"; fi
	done
	# Si cairo no puede crear la fuente, el PNG se guarda igual pero sin texto ni curvas (C4b)
	if grep -qE "failed to create cairo scaled font|Pango-(WARNING|CRITICAL)|Fontconfig (error|warning)" "$D/siril.log"; then
		ko "avisos de fuentes al dibujar el gráfico: $(grep -m1 -oE "failed to create cairo scaled font|Pango-[A-Z]+|Fontconfig [a-z]+" "$D/siril.log")"
	else
		ok "gráfico sin avisos de fuentes (pango/cairo/fontconfig)"
	fi
	[ -s "$D/perfil.png" ] && cp "$D/perfil.png" "$INF/"
	cp "$D/siril.log" "$INF/funciones.log"
else
	ko "sin result.fit del apilado: no se prueban las funciones"
fi
say ""

# ------------------------------------------------------------------ 4. tubería
say "== 4. modo tubería (-p, como lo usará la app)"
D=$R/tuberia
mkdir -p "$D"
cp "$PKG/pruebas/prueba.dng" "$D/"
rm -f "$SIRIL_PIPE_IN" "$SIRIL_PIPE_OUT"
(cd "$D" && PATH="$SIRIL_PKG/usr/bin" exec siril-cli -p -r "$SIRIL_PIPE_IN" -w "$SIRIL_PIPE_OUT" -d "$D") >"$D/siril.log" 2>&1 &
pid=$!
i=0
while [ ! -p "$SIRIL_PIPE_IN" ] || [ ! -p "$SIRIL_PIPE_OUT" ]; do
	sleep 1; i=$((i + 1))
	[ $i -gt 30 ] && break
done
if [ -p "$SIRIL_PIPE_IN" ] && [ -p "$SIRIL_PIPE_OUT" ]; then
	cat "$SIRIL_PIPE_OUT" >"$D/salida.txt" &
	lector=$!
	printf 'requires 1.3.0\nload prueba.dng\nsavetif por_tuberia\nexit\n' >"$SIRIL_PIPE_IN"
	wait $pid
	sleep 1
	kill $lector 2>/dev/null
	if grep -q "status: success savetif" "$D/salida.txt" && [ -s "$D/por_tuberia.tif" ]; then
		ok "comandos y estado por las tuberías de \$TMPDIR"
	else
		ko "el modo tubería no respondió como se esperaba (ver tuberia-salida.txt)"
	fi
else
	kill $pid 2>/dev/null
	ko "siril-cli no creó las tuberías en \$TMPDIR"
fi
cp "$D/siril.log" "$INF/tuberia.log"
[ -f "$D/salida.txt" ] && cp "$D/salida.txt" "$INF/tuberia-salida.txt"
say ""

# ------------------------------------------------------------------ resumen
if [ $CONSERVAR -eq 0 ]; then
	rm -rf "$R/apilado/lights" "$R/apilado/process" "$R/funciones/modulo.fit" "$R/funciones/fase.fit"
fi
if [ $fallos -eq 0 ]; then
	say "RESULTADO: todo OK ($oks comprobaciones)"
else
	say "RESULTADO: $fallos fallo(s), $oks comprobaciones OK"
fi
say "informe en: $INF"
[ $fallos -eq 0 ]
