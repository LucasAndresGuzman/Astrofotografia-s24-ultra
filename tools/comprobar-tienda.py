#!/usr/bin/env python3
"""comprobar-tienda.py — la ficha de tienda y la política de privacidad (I3) siguen valiendo.

  tools/comprobar-tienda.py      (lo corre tools/test-proyectos.sh)

1. Textos de fastlane/metadata/android: están en los dos idiomas y caben en los límites de Google
   Play (los de F-Droid son iguales o más anchos): título 30, breve 80, completa 4000.
2. Imágenes: icono 512×512, gráfico 1024×500 y entre 4 y 8 capturas de 1080×1920, las mismas en los dos.
3. web/app/privacidad.html: los mismos apartados y la misma fecha en español y en inglés; y la app no
   se conecta a ningún sitio ni usa ningún permiso que la política no diga.
Sin dependencias: lee las cabeceras de los PNG a mano. Sale con 1 si algo falla.
SPDX-License-Identifier: GPL-3.0-or-later
"""
import pathlib
import re
import struct
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
FICHA = RAIZ / 'fastlane/metadata/android'
IDIOMAS = ('es-ES', 'en-US')
LIMITES = {'title.txt': 30, 'short_description.txt': 80, 'full_description.txt': 4000}
fallos = []


def comprobar(cond, texto):
    if not cond:
        fallos.append(texto)


def medidas(ruta):
    b = ruta.read_bytes()[:26]
    if b[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    return struct.unpack('>II', b[16:24])


capturas = {}
for i in IDIOMAS:
    for archivo, tope in LIMITES.items():
        r = FICHA / i / archivo
        texto = r.read_text().strip() if r.exists() else ''
        comprobar(0 < len(texto) <= tope, f'{i}/{archivo}: {len(texto)} caracteres (de 1 a {tope})')
    im = FICHA / i / 'images'
    for archivo, tam in (('icon.png', (512, 512)), ('featureGraphic.png', (1024, 500))):
        r = im / archivo
        comprobar(r.exists() and medidas(r) == tam, f'{i}/{archivo}: falta o no mide {tam[0]}×{tam[1]}')
    comprobar((im / 'icon.png').exists() and (im / 'icon.png').stat().st_size <= 1024 * 1024, f'{i}/icon.png: más de 1 MB')
    caps = sorted((im / 'phoneScreenshots').glob('*.png'))
    capturas[i] = [c.name for c in caps]
    comprobar(4 <= len(caps) <= 8, f'{i}: {len(caps)} capturas (de 4 a 8)')
    for c in caps:
        comprobar(medidas(c) == (1080, 1920), f'{i}/{c.name}: no mide 1080×1920')
comprobar(capturas['es-ES'] == capturas['en-US'], 'no hay las mismas capturas en los dos idiomas')

# la política
html = (RAIZ / 'web/app/privacidad.html').read_text()
partes = re.findall(r'<article id="(es|en)".*?</article>', html, re.S)
articulos = dict(zip(partes, re.findall(r'<article id="(?:es|en)"(.*?)</article>', html, re.S)))
comprobar(set(articulos) == {'es', 'en'}, 'privacidad.html: faltan los dos idiomas')
if set(articulos) == {'es', 'en'}:
    for que, patron in (('apartados', '<h2>'), ('puntos', '<li>'), ('enlaces', 'href="[^"]+"'), ('fecha', 'datetime="[^"]+"')):
        a, b = (re.findall(patron, articulos[x]) for x in ('es', 'en'))
        comprobar(a == b, f'privacidad.html: {que} distintos en español e inglés')

# Lo que haría falta añadir a la política antes de usarlo. Los enlaces (href) no cuentan: solo se abren al tocarlos.
PERMISOS = r'geolocation|mediaDevices|getUserMedia|Notification\.|PushManager|navigator\.contacts|sendBeacon|document\.cookie|DeviceOrientation|DeviceMotion'
RED = r'''(?:fetch|import|importScripts|new (?:Worker|WebSocket|EventSource|URL)|\.open)\s*\(\s*[^)]{0,40}?['"`](?:https?|wss?):'''
for r in sorted([*(RAIZ / 'web/app').glob('*.js'), *(RAIZ / 'web/motor').glob('*.js'), *(RAIZ / 'web').glob('*.js')]):
    js = r.read_text()
    if r.name != 'comandos-siril.js':   # solo textos de ayuda
        for m in re.finditer(PERMISOS, js):
            fallos.append(f'{r.relative_to(RAIZ)}: usa «{m[0]}», que la política no dice')
    for m in re.finditer(RED, js):
        fallos.append(f'{r.relative_to(RAIZ)}: se conecta a otro sitio: {m[0][:80]}')
pagina = (RAIZ / 'web/app/index.html').read_text()
for m in re.finditer(r'<(?:script|img|iframe|link|source)\b[^>]*(?:src|href)="(?:https?:)?//[^"]*"', pagina + html):
    fallos.append(f'la página carga algo de otro sitio: {m[0][:90]}')
comprobar('href="privacidad.html"' in pagina, 'la app no enlaza la política de privacidad')

if fallos:
    print('\n'.join(f'FALLO {f}' for f in fallos), file=sys.stderr)
    sys.exit(1)
print(f'OK ficha de tienda (I3): textos, {len(capturas["es-ES"])} capturas por idioma, icono y gráfico; política de privacidad en los dos idiomas')
