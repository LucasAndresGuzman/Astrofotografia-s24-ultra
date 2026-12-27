#!/usr/bin/env python3
"""Licencias de lo que se publica, para la pantalla «Acerca de» (I2).

Copia las licencias de las fuentes de cada componente del motor wasm y escribe:
    web/app/licencias/<id>.txt   el texto tal cual (la pantalla lo pide al desplegarlo)
    web/app/licencias.js         la lista: nombre, versión, licencia, para qué, web

    tools/licencias.py                genera (hacen falta native/deps/src, siril/, Emscripten y
                                      build/catalogos-cache: tools/catalogos-web.sh)
    tools/licencias.py --comprobar    falla si algo no está al día o si el motor lleva algo sin
                                      declarar. Las fuentes que falten (en CI las dependencias
                                      salen de una caché) no se comparan, y lo dice.

La revisión de «no falta nada» mira cuatro sitios: las recetas de native/deps/recipes, los
subproyectos de Siril, los archivos de siril/src con copyright de otros y, si está compilado,
las bibliotecas de la orden de enlace del motor.
"""
import json
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, 'web', 'app', 'licencias')
MODULO = os.path.join(RAIZ, 'web', 'app', 'licencias.js')
EMSDK = os.path.join(os.environ.get('EMSDK', '/opt/emsdk'), 'upstream', 'emscripten')
DEPS = os.path.join(RAIZ, 'native', 'deps')

# Un texto es una ruta con prefijo: dep: (fuentes de la receta), siril:, em: (Emscripten), cat:
# (build/catalogos-cache). Con «#cabecera», solo el primer comentario del archivo. «=…» es literal.
GPL3 = '=El texto completo de la GPL versión 3 está en la entrada de Siril.\nThe full text of the GPL version 3 is in the Siril entry.'
GPL2 = 'siril:3rdparty_licenses/GPL-2.0-or-later.txt'


def c(grupo, id_, nombre, licencia, web, es, en, textos, receta=None, libs=(), src=(), sub=None):
    return dict(grupo=grupo, id=id_, nombre=nombre, licencia=licencia, web=web, para=[es, en], textos=textos,
                receta=receta, libs=libs, src=src, sub=sub)


def dep(id_, nombre, licencia, web, es, en, textos, libs):
    return c('bibliotecas', id_, nombre, licencia, web, es, en, [t if t[0] == '=' else f'dep:{t}' for t in textos], receta=id_, libs=libs)


COMPONENTES = [
    c('siril', 'siril', 'Siril', 'GPL-3.0-or-later', 'https://siril.org',
      'El motor: alinea, apila y procesa las fotos', 'The engine: aligns, stacks and processes the photos',
      ['siril:AUTHORS', 'siril:LICENSE.md'], libs=['siril', 'siril_headless']),
    c('siril', 'rawtherapee', 'RawTherapee', 'GPL-3.0-or-later', 'https://rawtherapee.com',
      'Medianas y desenfoques rápidos', 'Fast medians and blurs',
      ['siril:src/algos/median_fast.c#cabecera', 'siril:src/rt/gauss.h#cabecera', 'siril:src/rt/rt_algo.h#cabecera', 'siril:src/rt/boxblur.h#cabecera', GPL3],
      src=['rt/', 'algos/median_fast.c']),
    c('siril', 'librtprocess', 'librtprocess', 'GPL-3.0-or-later', 'https://github.com/CarVac/librtprocess',
      'Revelado del color de las fotos RAW (con código de SLEEF)', 'Colour demosaicing of RAW photos (with SLEEF code)',
      ['siril:subprojects/librtprocess/LICENSE.txt'], libs=['rtprocess'], sub='librtprocess'),
    c('siril', 'match', 'match (Michael Richmond)', 'GPL-2.0-or-later', 'https://ascl.net/1406.010',
      'Emparejar las estrellas de dos imágenes', 'Matching the stars of two images',
      ['siril:src/registration/matching/match.c#cabecera', GPL2], src=['registration/matching/']),
    c('siril', 'pss', 'PlanetarySystemStacker (Rolf Hempel)', 'GPL-3.0-or-later', 'https://github.com/Rolf-Hempel/PlanetarySystemStacker',
      'Apilar planetas por zonas: Siril sigue su método', 'Stacking planets by zones: Siril follows its method',
      ['siril:src/registration/mpp/mpp_ap.cpp#cabecera', GPL3]),
    c('siril', 'wcslib', 'WCSLIB', 'LGPL-3.0-or-later', 'https://www.atnf.csiro.au/computing/software/wcs/',
      'Coordenadas del cielo en la imagen', 'Sky coordinates in the image',
      ['siril:subprojects/wcslib/README', 'siril:subprojects/wcslib/COPYING.LESSER', 'siril:subprojects/wcslib/COPYING'], libs=['wcslib'], sub='wcslib'),
    c('siril', 'healpix', 'HEALPix C++', 'GPL-2.0-or-later', 'https://healpix.sourceforge.io',
      'División del cielo en celdas para los catálogos', 'Dividing the sky into cells for the catalogues',
      ['siril:subprojects/healpix_cxx/healpix_base.cc#cabecera', 'siril:subprojects/healpix_cxx/COPYING'], libs=['healpix_cxx_lib'], sub='healpix_cxx'),
    c('siril', 'htmesh', 'HTMesh (KStars)', 'BSD-3-Clause', 'https://invent.kde.org/education/kstars',
      'Buscar estrellas en los catálogos', 'Searching for stars in the catalogues',
      ['siril:subprojects/htmesh/README', 'siril:subprojects/htmesh/LICENSE'], libs=['htmesh'], sub='htmesh'),
    c('siril', 'kstars', 'KStars', 'GPL-2.0-or-later', 'https://kstars.kde.org',
      'Leer los catálogos de estrellas', 'Reading the star catalogues',
      ['siril:src/io/kstars/README', 'siril:src/io/kstars/binfile.h#cabecera', 'siril:src/io/kstars/byteorder.h#cabecera', GPL2], src=['io/kstars/']),
    c('siril', 'drizzle', 'Drizzle (STScI, AURA)', 'BSD-3-Clause', 'https://github.com/spacetelescope/drizzle',
      'Apilar con drizzle, la técnica del telescopio Hubble', 'Drizzle stacking, the Hubble telescope technique',
      ['siril:src/drizzle/cdrizzlebox.c#cabecera'], src=['drizzle/']),
    c('siril', 'imdeconv', 'imdeconv (Anger, Facciolo, Delbracio)', 'MIT', 'https://www.ipol.im/pub/art/2018/211/',
      'Nitidez: estimar y quitar el desenfoque', 'Sharpening: estimating and removing the blur',
      ['siril:src/filters/deconvolution/LICENSE', 'siril:src/algos/img_t/better_than_std.hpp#cabecera'], src=['filters/deconvolution/', 'algos/img_t/']),
    c('siril', 'nlbayes', 'NL-Bayes (Marc Lebrun)', 'GPL-3.0-or-later', 'https://www.ipol.im/pub/art/2013/16/',
      'Reducción de ruido', 'Noise reduction',
      ['siril:src/filters/nlbayes/README.txt', 'siril:src/filters/nlbayes/NlBayes.cpp#cabecera', GPL3], src=['filters/nlbayes/']),
    c('siril', 'da3d', 'DA3D (Pierazzo, Facciolo)', 'BSD-2-Clause', 'https://www.ipol.im/pub/art/2017/203/',
      'Reducción de ruido con más detalle', 'Noise reduction with more detail',
      ['siril:src/filters/da3d/LICENSE'], src=['filters/da3d/']),
    c('siril', 'eso-midas', 'ESO-MIDAS', 'GPL-2.0-or-later', 'https://www.eso.org/sci/software/esomidas/',
      'Transformadas wavelet', 'Wavelet transforms',
      ['siril:src/algos/pave.c#cabecera', GPL2],
      src=['algos/Def_Math.h', 'algos/Def_Mem.h', 'algos/Def_Wavelet.h', 'algos/io_wave.c', 'algos/pave.c', 'algos/reconstr.c', 'algos/transform.c']),
    c('siril', 'lcms2-fast-float', 'Little CMS: extensiones rápidas', 'GPL-3.0-or-later', 'https://www.littlecms.com',
      'Conversión de color más rápida', 'Faster colour conversion',
      ['siril:src/algos/lcms_acceleration/fast_float_sup.c#cabecera', 'siril:src/algos/lcms_acceleration/threaded_main.c#cabecera', GPL3],
      src=['algos/lcms_acceleration/']),
    c('siril', 'pipp', 'PIPP (Chris Garry)', 'GPL-3.0-or-later', 'https://sites.google.com/site/astropipp/',
      'Escribir vídeos AVI', 'Writing AVI videos',
      ['siril:src/io/avi_pipp/avi_writer.h#cabecera', GPL3], src=['io/avi_pipp/']),
    c('siril', 'tinyexpr', 'TinyExpr', 'Zlib', 'https://codeplea.com/tinyexpr',
      'Fórmulas entre imágenes', 'Formulas between images',
      ['siril:src/pixelMath/tinyexpr.c#licencia'], src=['pixelMath/tinyexpr.']),
    c('siril', 'guidedfilter', 'guided-filter (Atilim Cetin)', 'MIT', 'https://github.com/atilimcetin/guided-filter',
      'Filtro guiado', 'Guided filter',
      ['siril:src/opencv/guidedfilter.cpp#cabecera'], src=['opencv/guidedfilter.cpp']),
    c('siril', 'kombat', 'KOMBAT (Frédéric Trouche)', 'GPL-3.0-or-later', 'https://discuss.pixls.us/t/alignment-over-planetary-captures/30103',
      'Alinear capturas de planetas', 'Aligning planetary captures',
      ['siril:src/opencv/kombat/kombat.h#cabecera', GPL3], src=['opencv/kombat/']),
    c('siril', 'kplot', 'kplot (Kristaps Dzonsons)', 'ISC', 'https://github.com/kristapsdz/kplot',
      'Dibujar gráficos', 'Drawing plots',
      ['siril:subprojects/kplot/kplot.c#cabecera'], libs=['kplot'], sub='kplot'),

    dep('cairo', 'Cairo', 'LGPL-2.1-only OR MPL-1.1', 'https://www.cairographics.org', 'Dibujo', 'Drawing',
        ['COPYING', 'COPYING-LGPL-2.1', 'COPYING-MPL-1.1'], ['cairo']),
    dep('cfitsio', 'CFITSIO', 'CFITSIO', 'https://heasarc.gsfc.nasa.gov/fitsio/', 'Leer y escribir FITS (NASA)', 'Reading and writing FITS (NASA)',
        ['licenses/License.txt'], ['cfitsio']),
    dep('expat', 'Expat', 'MIT', 'https://libexpat.github.io', 'Leer XML', 'Reading XML', ['COPYING'], ['expat']),
    dep('fftw3f', 'FFTW', 'GPL-2.0-or-later', 'https://www.fftw.org', 'Transformadas de Fourier', 'Fourier transforms',
        ['COPYRIGHT', 'COPYING'], ['fftw3f', 'fftw3f_threads']),
    dep('fontconfig', 'Fontconfig', 'MIT', 'https://www.freedesktop.org/wiki/Software/fontconfig/', 'Buscar tipos de letra', 'Finding fonts',
        ['COPYING'], ['fontconfig']),
    dep('freetype', 'FreeType', 'FTL OR GPL-2.0-or-later', 'https://freetype.org', 'Dibujar letras', 'Drawing text',
        ['=Portions of this software are copyright © 2024 The FreeType Project (www.freetype.org). All rights reserved.', 'LICENSE.TXT', 'docs/FTL.TXT'], ['freetype']),
    dep('fribidi', 'GNU FriBidi', 'LGPL-2.1-or-later', 'https://github.com/fribidi/fribidi', 'Texto de derecha a izquierda', 'Right-to-left text',
        ['COPYING'], ['fribidi']),
    dep('glib', 'GLib', 'LGPL-2.1-or-later', 'https://docs.gtk.org/glib/', 'Base de Siril: hilos, archivos y listas', "Siril's foundation: threads, files and lists",
        ['COPYING'], ['glib-2.0', 'gio-2.0', 'gobject-2.0', 'gmodule-2.0']),
    dep('gsl', 'GNU Scientific Library', 'GPL-3.0-or-later', 'https://www.gnu.org/software/gsl/', 'Cálculo numérico', 'Numerical computing',
        ['COPYING'], ['gsl', 'gslcblas']),
    dep('harfbuzz', 'HarfBuzz', 'MIT-Modern-Variant', 'https://harfbuzz.github.io', 'Componer texto', 'Shaping text', ['COPYING'], ['harfbuzz']),
    dep('lcms2', 'Little CMS', 'MIT', 'https://www.littlecms.com', 'Perfiles de color', 'Colour profiles', ['LICENSE'], ['lcms2']),
    dep('libffi', 'libffi', 'MIT', 'https://sourceware.org/libffi/', 'Llamadas entre funciones (GLib)', 'Function calls (GLib)', ['LICENSE'], ['ffi']),
    dep('libjpeg-turbo', 'libjpeg-turbo', 'IJG AND BSD-3-Clause', 'https://libjpeg-turbo.org', 'Leer y escribir JPG', 'Reading and writing JPG',
        ['=This software is based in part on the work of the Independent JPEG Group.', 'LICENSE.md', 'README.ijg'], ['jpeg']),
    dep('libpng', 'libpng', 'libpng-2.0', 'http://www.libpng.org/pub/png/libpng.html', 'Leer y escribir PNG', 'Reading and writing PNG', ['LICENSE'], ['png16']),
    dep('libraw', 'LibRaw', 'LGPL-2.1-only OR CDDL-1.0', 'https://www.libraw.org', 'Leer las fotos RAW de las cámaras', 'Reading RAW photos from cameras',
        ['COPYRIGHT', 'LICENSE.LGPL', 'LICENSE.CDDL'], ['raw']),
    dep('libtiff', 'LibTIFF', 'libtiff', 'https://libtiff.gitlab.io/libtiff/', 'Leer y escribir TIFF', 'Reading and writing TIFF', ['LICENSE.md'], ['tiff']),
    dep('opencv', 'OpenCV', 'Apache-2.0', 'https://opencv.org', 'Transformar y remuestrear imágenes', 'Transforming and resampling images',
        ['COPYRIGHT', 'LICENSE', 'modules/flann/include/opencv2/flann/kdtree_index.h#cabecera', 'modules/calib3d/src/rho.cpp#cabecera'],
        ['opencv_calib3d', 'opencv_core', 'opencv_features2d', 'opencv_flann', 'opencv_imgproc', 'opencv_stitching']),
    dep('pango', 'Pango', 'LGPL-2.0-or-later', 'https://www.gtk.org/docs/architecture/pango', 'Componer texto', 'Text layout',
        ['COPYING'], ['pango-1.0', 'pangocairo-1.0', 'pangoft2-1.0']),
    dep('pcre2', 'PCRE2', 'BSD-3-Clause', 'https://www.pcre.org', 'Expresiones regulares', 'Regular expressions', ['LICENCE'], ['pcre2-8']),
    dep('pixman', 'Pixman', 'MIT', 'https://www.pixman.org', 'Dibujo de píxeles (Cairo)', 'Pixel drawing (Cairo)', ['COPYING'], ['pixman-1']),
    dep('proxy-libintl', 'proxy-libintl', 'LGPL-2.0-or-later', 'https://github.com/frida/proxy-libintl', 'Sustituto pequeño de gettext', 'Small gettext replacement',
        ['COPYING'], ['intl']),
    dep('yyjson', 'yyjson', 'MIT', 'https://github.com/ibireme/yyjson', 'Leer JSON', 'Reading JSON', ['LICENSE'], ['yyjson']),
    dep('zlib', 'zlib', 'Zlib', 'https://zlib.net', 'Compresión', 'Compression', ['LICENSE'], ['z']),

    c('entorno', 'emscripten', 'Emscripten', 'MIT OR NCSA', 'https://emscripten.org',
      'Lleva Siril al navegador (WebAssembly)', 'Brings Siril to the browser (WebAssembly)', ['em:LICENSE']),
    c('entorno', 'musl', 'musl', 'MIT', 'https://musl.libc.org', 'Biblioteca de C', 'C library', ['em:system/lib/libc/musl/COPYRIGHT']),
    c('entorno', 'llvm', 'LLVM: libc++, libc++abi, libunwind, compiler-rt y OpenMP', 'Apache-2.0 WITH LLVM-exception', 'https://llvm.org',
      'Biblioteca de C++ e hilos en paralelo', 'C++ library and parallel threads',
      [f'em:system/lib/{x}/LICENSE.TXT' for x in ('libcxx', 'libcxxabi', 'libunwind', 'compiler-rt', 'openmp')]),
    c('entorno', 'dlmalloc', 'dlmalloc (Doug Lea)', 'CC0-1.0', 'https://gee.cs.oswego.edu/dl/html/malloc.html', 'Reparto de la memoria', 'Memory allocation',
      ['=dlmalloc, by Doug Lea, has been released to the public domain, as explained at\nhttp://creativecommons.org/publicdomain/zero/1.0/']),

    c('datos', 'catalogos', 'Hipparcos y Tycho-2 (ESA), vía KStars', 'GPL-2.0-or-later', 'https://www.cosmos.esa.int/web/hipparcos',
      'Catálogos de estrellas para la astrometría', 'Star catalogues for plate solving',
      ['siril:src/io/kstars/KStars_catalogues_LICENSES.txt',
       'cat:kstars-data/usr/share/doc/kstars-data/copyright', 'cat:kstars-data-extra-tycho2/usr/share/doc/kstars-data-extra-tycho2/copyright']),
]

# Código de Siril con copyright de otros que no llega al motor: no hay que declararlo
FUERA_DEL_MOTOR = ('gui-gtk4/', 'tests/', 'io/SirilJpegXLWrapper.cpp')   # JPEG XL: sin compilar (HAVE_LIBJXL)


def leer(ruta):
    with open(ruta, 'rb') as f:
        b = f.read()
    try:
        s = b.decode('utf-8')
    except UnicodeDecodeError:
        s = b.decode('latin-1')
    return s.replace('\r\n', '\n').replace('\f', '\n')


def version_receta(id_):
    m = re.search(r'^VERSION=(\S+)', leer(os.path.join(DEPS, 'recipes', f'{id_}.sh')), re.M)
    return m[1].strip('"')


def version_emscripten():
    return re.search(r'^EM_VERSION=(\S+)', leer(os.path.join(RAIZ, 'tools', 'setup-emsdk.sh')), re.M)[1]


def version_siril():
    return re.search(r"^\s*version : '([^']+)'", leer(os.path.join(RAIZ, 'siril', 'meson.build')), re.M)[1]


def version(comp):
    if comp['receta']:
        return version_receta(comp['receta']).split('-')[0]
    return {'siril': version_siril, 'emscripten': version_emscripten}.get(comp['id'], lambda: '')()


def carpeta_receta(id_):
    v = version_receta(id_)
    nombre = {'fftw3f': 'fftw', 'libraw': 'LibRaw', 'libtiff': 'tiff'}.get(id_, id_)
    return os.path.join(DEPS, 'src', f'{nombre}-{v}')


def ruta_de(texto, comp):
    prefijo, _, resto = texto.partition(':')
    base = {'dep': lambda: carpeta_receta(comp['receta']), 'siril': lambda: os.path.join(RAIZ, 'siril'),
            'em': lambda: EMSDK, 'cat': lambda: os.path.join(RAIZ, 'build', 'catalogos-cache')}[prefijo]()
    archivo, _, parte = resto.partition('#')
    return os.path.join(base, archivo), archivo, parte


def cabecera(s, que):
    """El primer comentario del archivo que habla de copyright (o, con «licencia», de sus permisos)."""
    busca = {'cabecera': r'copyright|\(c\)|SPDX', 'licencia': r'Permission is granted'}[que]
    for m in re.finditer(r'/\*.*?\*/|(?:^[ \t]*//[^\n]*\n)+', s, re.S | re.M):
        if re.search(busca, m[0], re.I):
            t = re.sub(r'^/\*+|\**\*/$', '', m[0].strip())
            lineas = [re.sub(r'^\s*(?://+|\*+(?!\w))\s?', '', x).rstrip() for x in t.split('\n')]
            return '\n'.join(lineas).strip('\n')
    raise SystemExit('sin cabecera de copyright')


def texto(comp):
    """El .txt de un componente, o None si falta alguna fuente."""
    partes = []
    for t in comp['textos']:
        if t[0] == '=':
            partes.append(t[1:])
            continue
        ruta, archivo, parte = ruta_de(t, comp)
        if not os.path.isfile(ruta):
            return None
        s = leer(ruta)
        s = cabecera(s, parte) if parte else s.strip('\n')
        partes.append(f'===== {archivo} =====\n\n{s}' if len(comp['textos']) > 1 else s)
    return '\n\n\n'.join('\n'.join(x.rstrip() for x in p.split('\n')) for p in partes) + '\n'


def modulo():
    js = lambda x: json.dumps(x, ensure_ascii=False)
    lineas = [
        '// licencias.js — lo que lleva la app y su licencia, para «Acerca de» (I2).',
        '// SPDX-License-Identifier: GPL-3.0-or-later',
        '// Lo genera tools/licencias.py: no editar a mano. El texto de cada una, en licencias/<id>.txt.',
        '// [grupo, id, nombre, versión, licencia (SPDX), web, para qué en español, en inglés]',
        'export const LICENCIAS = [',
    ]
    for x in COMPONENTES:
        lineas.append('  [' + ', '.join(js(v) for v in (x['grupo'], x['id'], x['nombre'], version(x), x['licencia'], x['web'], *x['para'])) + '],')
    return '\n'.join(lineas + ['];', ''])


def revisar():
    """Lo que el motor lleva y nadie declara."""
    mal = []
    ids = [x['id'] for x in COMPONENTES]
    if len(ids) != len(set(ids)):
        mal.append('hay componentes repetidos')
    recetas = {f[:-3] for f in os.listdir(os.path.join(DEPS, 'recipes')) if f.endswith('.sh')}
    mal += [f'receta sin declarar: {r}' for r in sorted(recetas - {x['receta'] for x in COMPONENTES})]
    subs = {x['sub'] for x in COMPONENTES} | {'yyjson'}   # yyjson: la misma que la receta
    carpeta = os.path.join(RAIZ, 'siril', 'subprojects')
    mal += [f'subproyecto de Siril sin declarar: {d}' for d in sorted(os.listdir(carpeta)) if os.path.isdir(os.path.join(carpeta, d)) and d not in subs]

    # archivos de Siril con el copyright de otros
    src = os.path.join(RAIZ, 'siril', 'src')
    declarados = tuple(p for x in COMPONENTES for p in x['src']) + FUERA_DEL_MOTOR
    vistos = 0
    for d, _, archivos in os.walk(src):
        for f in archivos:
            rel = os.path.relpath(os.path.join(d, f), src)
            if not (f.endswith(('.c', '.h', '.cpp', '.hpp', '.cc')) or 'LICENSE' in f):
                continue
            s = leer(os.path.join(d, f))[:6000]
            ajeno = [x for x in re.findall(r'^.*(?:copyright|SPDX-FileCopyrightText).*$', s, re.I | re.M)
                     if re.search(r'\(c\)|©|\d{4}', x, re.I) and not re.search(r'free-astro|Meyer', x, re.I)]
            if ajeno:
                vistos += 1
                if not rel.startswith(declarados):
                    mal.append(f'código de otros sin declarar en Siril: {rel}: {ajeno[0].strip()[:90]}')

    # bibliotecas de la orden de enlace
    ninja = os.path.join(RAIZ, 'build', 'siril-wasm', 'build.ninja')
    libs = set()
    if os.path.isfile(ninja):
        m = re.search(r'^build src/siril-cli\.js:.*(?:\n .*)*', leer(ninja), re.M)
        libs = {x for x in re.findall(r'/?lib([\w.+-]+)\.a\b', m[0])}
        declaradas = {l for x in COMPONENTES for l in x['libs']}
        mal += [f'biblioteca enlazada sin declarar: lib{l}.a' for l in sorted(libs - declaradas)]
    return mal, vistos, libs


def main():
    comprobar = '--comprobar' in sys.argv[1:]
    mal, vistos, libs = revisar()
    sin_fuente = []
    escribir = {MODULO: modulo()}
    for x in COMPONENTES:
        ruta = os.path.join(SALIDA, f"{x['id']}.txt")
        s = texto(x)
        if s is None:
            sin_fuente.append(x['id'])
            if not os.path.isfile(ruta) or os.path.getsize(ruta) < 50:
                mal.append(f"falta web/app/licencias/{x['id']}.txt")
        else:
            escribir[ruta] = s
    sobran = set(os.listdir(SALIDA) if os.path.isdir(SALIDA) else []) - {f"{x['id']}.txt" for x in COMPONENTES}
    if comprobar:
        mal += [f'sobra web/app/licencias/{f}' for f in sorted(sobran)]
        for ruta, s in escribir.items():
            if not os.path.isfile(ruta) or leer(ruta) != s:
                mal.append(f'{os.path.relpath(ruta, RAIZ)} no está al día: tools/licencias.py')
    elif sin_fuente:
        mal.append(f"sin las fuentes de: {', '.join(sin_fuente)}")
    if mal:
        sys.exit('licencias: ' + '\nlicencias: '.join(mal))
    if not comprobar:
        os.makedirs(SALIDA, exist_ok=True)
        for ruta, s in escribir.items():
            with open(ruta, 'w', encoding='utf-8') as f:
                f.write(s)
        for f in sobran:
            print(f'aviso: sobra web/app/licencias/{f}')
    print(f"licencias: {len(COMPONENTES)} componentes; {vistos} archivos de Siril con código de otros, "
          f"{f'{len(libs)} bibliotecas enlazadas' if libs else 'motor sin compilar (bibliotecas enlazadas sin revisar)'}, todo declarado"
          + (f"; textos sin comparar por falta de fuentes: {len(sin_fuente)}" if sin_fuente else ''))


if __name__ == '__main__':
    main()
