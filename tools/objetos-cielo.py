#!/usr/bin/env python3
"""Lista de objetos del cielo para elegir el centro aproximado de la astrometría (G2b).

Lee los datos de anotación de Siril (siril/data: messier.csv, stars.csv,
constellationsnames.csv) y les añade los nombres en español, más unos objetos fuera del
catálogo Messier que se fotografían mucho (sobre todo del cielo austral). Escribe un módulo
JavaScript compacto:

    tools/objetos-cielo.py [SALIDA]        (por defecto web/app/objetos-cielo.js)

Cada objeto: [tipo, nombre, nombre en español, nombre en inglés, ra, dec, otros nombres,
magnitud, diámetro en minutos de arco] con tipo 'm' (Messier), 'e' (estrella), 'c'
(constelación) u 'o' (otro); ra y dec J2000 en grados; los dos últimos solo si se saben.
Además, las líneas de las constelaciones (constellations.csv) para anotar la imagen (G2c):
LINEAS = [ra, dec, ra1, dec1, …], un segmento cada cuatro números.
Siempre sale igual: se puede comprobar con --comprobar.
"""
import csv
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS = os.path.join(RAIZ, 'siril', 'data')

MESSIER_ES = {
    'M1': 'Nebulosa del Cangrejo', 'M6': 'Cúmulo de la Mariposa', 'M7': 'Cúmulo de Ptolomeo',
    'M8': 'Nebulosa de la Laguna', 'M11': 'Cúmulo del Pato Salvaje',
    'M13': 'Gran Cúmulo de Hércules', 'M16': 'Nebulosa del Águila', 'M17': 'Nebulosa Omega',
    'M20': 'Nebulosa Trífida', 'M22': 'Gran Cúmulo de Sagitario',
    'M24': 'Pequeña Nube Estelar de Sagitario', 'M27': 'Nebulosa Dumbbell',
    'M31': 'Galaxia de Andrómeda', 'M33': 'Galaxia del Triángulo', 'M42': 'Nebulosa de Orión',
    'M43': 'Nebulosa de De Mairan', 'M44': 'Cúmulo del Pesebre', 'M45': 'Pléyades',
    'M51': 'Galaxia del Remolino', 'M57': 'Nebulosa del Anillo', 'M63': 'Galaxia del Girasol',
    'M64': 'Galaxia del Ojo Negro', 'M76': 'Pequeña Dumbbell', 'M81': 'Galaxia de Bode',
    'M82': 'Galaxia del Cigarro', 'M83': 'Galaxia del Molinillo Austral',
    'M97': 'Nebulosa del Búho', 'M101': 'Galaxia del Molinillo', 'M104': 'Galaxia del Sombrero',
}

# fuera de Messier: [nombre, español, inglés, ra, dec, otros]
OTROS = [
    ['LMC', 'Gran Nube de Magallanes', 'Large Magellanic Cloud', 80.894, -69.756, 'Nube Mayor de Magallanes', None, 650],
    ['SMC', 'Pequeña Nube de Magallanes', 'Small Magellanic Cloud', 13.187, -72.829, 'Nube Menor de Magallanes', None, 320],
    ['NGC 3372', 'Nebulosa de Carina', 'Carina Nebula', 161.265, -59.867, 'Eta Carinae', None, 120],
    ['NGC 5139', 'Omega Centauri', 'Omega Centauri', 201.697, -47.480, '', None, 36],
    ['NGC 104', '47 Tucanae', '47 Tucanae', 6.024, -72.081, '', None, 31],
    ['NGC 4755', 'Joyero', 'Jewel Box', 193.400, -60.370, 'Caja de Joyas|Kappa Crucis', None, 10],
    ['IC 2602', 'Pléyades del Sur', 'Southern Pleiades', 160.740, -64.400, 'Theta Carinae', None, 50],
    ['NGC 5128', 'Centauro A', 'Centaurus A', 201.365, -43.019, '', None, 25],
    ['NGC 2070', 'Nebulosa de la Tarántula', 'Tarantula Nebula', 84.676, -69.101, '30 Doradus', None, 40],
    ['Saco de Carbón', '', 'Coalsack Nebula', 192.500, -62.500, '', None, 420],
    ['NGC 869', 'Doble Cúmulo de Perseo', 'Double Cluster', 34.750, 57.130, 'NGC 884|h Persei|chi Persei', None, 60],
    ['NGC 7000', 'Nebulosa Norteamérica', 'North America Nebula', 314.820, 44.520, '', None, 120],
    ['NGC 2237', 'Nebulosa Roseta', 'Rosette Nebula', 97.980, 4.950, 'NGC 2244', None, 80],
    ['Mel 25', 'Híades', 'Hyades', 66.750, 15.870, '', None, 330],
    ['B33', 'Nebulosa Cabeza de Caballo', 'Horsehead Nebula', 85.250, -2.460, '', None, 8],
    ['NGC 2024', 'Nebulosa de la Llama', 'Flame Nebula', 85.420, -1.850, '', None, 30],
    ['Tres Marías', '', "Orion's Belt", 84.053, -1.202, 'Cinturón de Orión|Alnilam'],
    ['Sgr A*', 'Centro de la Vía Láctea', 'Galactic Center', 266.417, -29.008, 'Centro galáctico'],
]

CONSTELACIONES_ES = {
    'Andromeda': 'Andrómeda', 'Antlia': 'Máquina Neumática', 'Apus': 'Ave del Paraíso',
    'Aquarius': 'Acuario', 'Aquila': 'Águila', 'Ara': 'Altar', 'Aries': 'Aries',
    'Auriga': 'Auriga', 'Bootes': 'Boyero', 'Caelum': 'Cincel', 'Camelopardalis': 'Jirafa',
    'Cancer': 'Cáncer', 'Canes Venatici': 'Perros de Caza', 'Canis Major': 'Can Mayor',
    'Canis Minor': 'Can Menor', 'Capricornus': 'Capricornio', 'Carina': 'Quilla',
    'Cassiopeia': 'Casiopea', 'Centaurus': 'Centauro', 'Cepheus': 'Cefeo', 'Cetus': 'Ballena',
    'Chamaeleon': 'Camaleón', 'Circinus': 'Compás', 'Columba': 'Paloma',
    'Coma Berenices': 'Cabellera de Berenice', 'Corona Australis': 'Corona Austral',
    'Corona Borealis': 'Corona Boreal', 'Corvus': 'Cuervo', 'Crater': 'Copa',
    'Crux': 'Cruz del Sur', 'Cygnus': 'Cisne', 'Delphinus': 'Delfín', 'Dorado': 'Dorado',
    'Draco': 'Dragón', 'Equuleus': 'Caballo Menor', 'Eridanus': 'Erídano', 'Fornax': 'Horno',
    'Gemini': 'Géminis', 'Grus': 'Grulla', 'Hercules': 'Hércules', 'Horologium': 'Reloj',
    'Hydra': 'Hidra', 'Hydrus': 'Hidra Macho', 'Indus': 'Indio', 'Lacerta': 'Lagarto',
    'Leo': 'Leo', 'Leo Minor': 'León Menor', 'Lepus': 'Liebre', 'Libra': 'Libra',
    'Lupus': 'Lobo', 'Lynx': 'Lince', 'Lyra': 'Lira', 'Mensa': 'Mesa',
    'Microscopium': 'Microscopio', 'Monoceros': 'Unicornio', 'Musca': 'Mosca',
    'Norma': 'Escuadra', 'Octans': 'Octante', 'Ophiuchus': 'Ofiuco', 'Orion': 'Orión',
    'Pavo': 'Pavo', 'Pegasus': 'Pegaso', 'Perseus': 'Perseo', 'Phoenix': 'Fénix',
    'Pictor': 'Pintor', 'Pisces': 'Piscis', 'Piscis Austrinus': 'Pez Austral',
    'Puppis': 'Popa', 'Pyxis': 'Brújula', 'Reticulum': 'Retículo', 'Sagitta': 'Flecha',
    'Sagittarius': 'Sagitario', 'Scorpius': 'Escorpio', 'Sculptor': 'Escultor',
    'Scutum': 'Escudo', 'Serpens': 'Serpiente', 'Sextans': 'Sextante', 'Taurus': 'Tauro',
    'Telescopium': 'Telescopio', 'Triangulum': 'Triángulo',
    'Triangulum Australe': 'Triángulo Austral', 'Tucana': 'Tucán', 'Ursa Major': 'Osa Mayor',
    'Ursa Minor': 'Osa Menor', 'Vela': 'Vela', 'Virgo': 'Virgo', 'Volans': 'Pez Volador',
    'Vulpecula': 'Zorra',
}

# estrellas: el nombre que se usa en español cuando no es el de los datos de Siril
ESTRELLAS_ES = {
    'Sirius': 'Sirio', 'Canopus': 'Canopo', 'Arcturus': 'Arturo', 'Spica': 'Espiga',
    'Regulus': 'Régulo', 'Aldebaran': 'Aldebarán', 'Polaris': 'Estrella Polar',
    'Rigil Kentaurus': 'Alfa Centauri', 'Castor': 'Cástor', 'Pollux': 'Pólux',
    'Altair': 'Altair', 'Deneb': 'Deneb', 'Procyon': 'Proción', 'Hadar': 'Hadar',
    'Achernar': 'Achernar', 'Fomalhaut': 'Fomalhaut', 'Antares': 'Antares',
}
# de los nombres de Siril, cuál es el principal (si no, el primero sin espacios)
PRINCIPAL = {'alf CMa': 'Sirius', 'alf UMi': 'Polaris', 'bet Cen': 'Hadar',
             'alf Cen A': 'Rigil Kentaurus'}
# estrellas muy conocidas que en los datos de Siril no tienen nombre
SIN_NOMBRE = {'alf01 Cru': 'Acrux'}

GRIEGO = {
    'alf': 'α', 'bet': 'β', 'gam': 'γ', 'del': 'δ', 'eps': 'ε', 'zet': 'ζ', 'eta': 'η',
    'tet': 'θ', 'iot': 'ι', 'kap': 'κ', 'lam': 'λ', 'mu.': 'μ', 'nu.': 'ν', 'ksi': 'ξ',
    'omi': 'ο', 'pi.': 'π', 'rho': 'ρ', 'sig': 'σ', 'tau': 'τ', 'ups': 'υ', 'phi': 'φ',
    'chi': 'χ', 'psi': 'ψ', 'ome': 'ω',
}


def bayer(nombre):
    """«alf Ori» → «α Ori»; «gam01 And» → «γ¹ And»."""
    partes = nombre.split(' ')
    letra = partes[0]
    pref, num = letra[:3], letra[3:].lstrip('0')
    if pref in GRIEGO:
        sup = ''.join('⁰¹²³⁴⁵⁶⁷⁸⁹'[int(c)] for c in num if c.isdigit())
        return ' '.join([GRIEGO[pref] + sup] + partes[1:])
    return nombre


def titulo(x):
    return x.title() if x.isupper() else x


def filas(nombre):
    with open(os.path.join(DATOS, nombre), newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def numero(x):
    try:
        return round(float(x), 2)
    except ValueError:
        return None


def lineas():
    r = []
    for f in filas('constellations.csv'):
        r += [round(float(f[k]), 3) for k in ('ra', 'dec', 'ra1', 'dec1')]
    return r


def objetos():
    lista = []
    for f in filas('messier.csv'):
        alias = [a for a in f['alias'].split('/') if a]
        ingles = next((a for a in alias if not a[:3] in ('NGC', 'Sh2') and not a.startswith(('IC', 'Mel', 'Cr'))), '')
        otros = [a.replace('NGC', 'NGC ').replace('Sh2-', 'Sh2-') for a in alias if a != ingles]
        lista.append(['m', f['name'], MESSIER_ES.get(f['name'], ''), titulo(ingles),
                      float(f['ra']), float(f['dec']), '|'.join(otros), numero(f['mag']), numero(f['diameter'])])
    for f in filas('stars.csv'):
        alias = [titulo(a) for a in f['alias'].split('/') if a] or ([SIN_NOMBRE[f['name']]] if f['name'] in SIN_NOMBRE else [])
        if not alias:
            continue
        principal = PRINCIPAL.get(f['name']) or next((a for a in alias if ' ' not in a), alias[0])
        otros = [a for a in alias if a != principal] + [bayer(f['name'])]
        es = ESTRELLAS_ES.get(principal, '')
        lista.append(['e', principal, es if es != principal else '', '', float(f['ra']), float(f['dec']),
                      '|'.join(otros), numero(f['mag'])])
    constelaciones = filas('constellationsnames.csv')
    # a los datos de Siril les falta Libra (centro de la IAU)
    if not any(f['name'] == 'Libra' for f in constelaciones):
        constelaciones.append({'name': 'Libra', 'alias': 'Lib', 'ra': '227.75', 'dec': '-15.23'})
    for f in constelaciones:
        lista.append(['c', f['name'], CONSTELACIONES_ES.get(f['name'], ''), '', float(f['ra']), float(f['dec']),
                      f['alias']])
    for o in OTROS:
        lista.append(['o', *o])
    return lista


def modulo(lista):
    import json
    lineas = [
        '// objetos-cielo.js — objetos para elegir el centro aproximado de la astrometría (G2b).',
        '// Generado por tools/objetos-cielo.py a partir de siril/data (GPL-3.0-or-later): no editar.',
        '// [tipo, nombre, español, inglés, ra, dec, otros nombres «|», magnitud, diámetro (′)];',
        '// tipo m, e, c u o; los dos últimos solo si se saben.',
        'export const OBJETOS = [',
    ]
    for o in lista:
        o = list(o)
        o[4], o[5] = round(o[4], 4), round(o[5], 4)
        while o[-1] is None:
            o.pop()
        lineas.append('  ' + json.dumps(o, ensure_ascii=False) + ',')
    lineas.append('];')
    lineas.append('// líneas de las constelaciones (G2c): ra, dec, ra1, dec1 de cada segmento')
    lineas.append('export const LINEAS = [')
    numeros = globals()['lineas']()
    for i in range(0, len(numeros), 16):
        lineas.append('  ' + ', '.join(f'{v:g}' for v in numeros[i:i + 16]) + ',')
    lineas.append('];')
    return '\n'.join(lineas) + '\n'


def main():
    args = [a for a in sys.argv[1:] if a != '--comprobar']
    salida = args[0] if args else os.path.join(RAIZ, 'web', 'app', 'objetos-cielo.js')
    texto = modulo(objetos())
    if '--comprobar' in sys.argv:
        actual = open(salida, encoding='utf-8').read() if os.path.exists(salida) else ''
        if actual != texto:
            sys.exit(f'{salida} no está al día: tools/objetos-cielo.py')
        print(f'{salida} al día')
        return
    with open(salida, 'w', encoding='utf-8') as f:
        f.write(texto)
    print(f'{salida}: {len(objetos())} objetos, {len(lineas()) // 4} segmentos, {len(texto.encode()) / 1024:.1f} kB')


if __name__ == '__main__':
    main()
