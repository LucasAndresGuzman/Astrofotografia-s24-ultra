#!/usr/bin/env python3
# Filtra los avisos -Wcast-function-type de clang y deja solo los casts que fallan en
# WebAssembly: allí una llamada indirecta debe coincidir en número de argumentos y en el tipo
# wasm de cada uno (i32/i64/f32/f64) y del retorno. Que cambie el tipo de puntero da igual.
# Uso: casts-wasm.py registro-de-compilacion.log [--resumen]
import re, sys

# Typedefs de GLib/GObject/GIO más comunes: (retorno, [parámetros]) en tipos C
TD = {
 'GDestroyNotify': ('void', ['p']), 'GFunc': ('void', ['p', 'p']),
 'GCompareFunc': ('int', ['p', 'p']), 'GCompareDataFunc': ('int', ['p', 'p', 'p']),
 'GEqualFunc': ('int', ['p', 'p']), 'GHashFunc': ('int', ['p']), 'GHFunc': ('void', ['p', 'p', 'p']),
 'GHRFunc': ('int', ['p', 'p', 'p']), 'GSourceFunc': ('int', ['p']), 'GCallback': ('void', []),
 'GClosureNotify': ('void', ['p', 'p']), 'GCopyFunc': ('p', ['p', 'p']), 'GFreeFunc': ('void', ['p']),
 'GBoxedCopyFunc': ('p', ['p']), 'GBoxedFreeFunc': ('void', ['p']), 'GThreadFunc': ('p', ['p']),
 'GClassInitFunc': ('void', ['p', 'p']), 'GInstanceInitFunc': ('void', ['p', 'p']),
 'GInterfaceInitFunc': ('void', ['p', 'p']), 'GClassFinalizeFunc': ('void', ['p', 'p']),
 'GBaseInitFunc': ('void', ['p']), 'GBaseFinalizeFunc': ('void', ['p']),
 'GTraverseFunc': ('int', ['p', 'p', 'p']), 'GNodeTraverseFunc': ('int', ['p', 'p']),
 'GNodeForeachFunc': ('void', ['p', 'p']), 'GDataForeachFunc': ('void', ['int', 'p', 'p']),
 'GWeakNotify': ('void', ['p', 'p']), 'GToggleNotify': ('void', ['p', 'p', 'int']),
 'GAsyncReadyCallback': ('void', ['p', 'p', 'p']), 'GChildWatchFunc': ('void', ['int', 'int', 'p']),
 'GSpawnChildSetupFunc': ('void', ['p']), 'GIOFunc': ('int', ['p', 'int', 'p']),
 'GObjectFinalizeFunc': ('void', ['p']), 'GTestFunc': ('void', []), 'GVoidFunc': ('void', []),
}
W64 = re.compile(r'\b(double|gdouble|float|gfloat|long long|gint64|guint64|int64_t|uint64_t|goffset|time_t|gint64)\b')

def wasm(t):
    t = t.strip()
    if t in ('p',): return 'i32'
    if '*' in t or t.endswith(']'): return 'i32'
    if re.search(r'\b(double|gdouble)\b', t): return 'f64'
    if re.search(r'\b(float|gfloat)\b', t): return 'f32'
    if re.search(r'\b(long long|gint64|guint64|int64_t|uint64_t|goffset|time_t)\b', t): return 'i64'
    if t in ('void', ''): return 'void'
    return 'i32'

def split_params(s):
    out, depth, cur = [], 0, ''
    for c in s:
        if c == '(': depth += 1
        elif c == ')': depth -= 1
        if c == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += c
    if cur.strip(): out.append(cur)
    if len(out) == 1 and out[0].strip() == 'void': return []
    return out

def parse(t):
    t = t.strip()
    if t in TD: r, ps = TD[t]; return wasm(r), [wasm(p) for p in ps]
    m = re.match(r'^(.*?)\s*\(\*\)\((.*)\)$', t)
    if not m: return None
    return wasm(m.group(1)), [wasm(p) for p in split_params(m.group(2))]

rx = re.compile(r"^(\S+?):(\d+):\d+: warning: cast from '([^']*)'(?: \(aka '[^']*'\))? "
                r"to '([^']*)'")
ansi = re.compile(r'\x1b\[[0-9;]*m')
vistos, malos = set(), []
for linea in open(sys.argv[1], errors='replace'):
    m = rx.match(ansi.sub('', linea))
    if not m: continue
    f, n, a, b = m.groups()
    clave = (f.split('/../')[-1].replace('../', ''), n, a, b)
    if clave in vistos: continue
    vistos.add(clave)
    pa, pb = parse(a), parse(b)
    if pa is None or pb is None:
        malos.append((clave, '?')); continue
    # Casts a/desde void (*)(void) (G_CALLBACK, G_SOURCE_FUNC): son pasos intermedios, la
    # función original no se ve aquí
    if b == 'GCallback' or pb == ('void', []) or pa == ('void', []):
        continue
    if pa != pb:
        malos.append((clave, f"{pa} -> {pb}"))
for (f, n, a, b), d in sorted(malos):
    print(f"{f}:{n}: {a} -> {b}   [{d}]")
print(f"# {len(malos)} casts peligrosos en wasm de {len(vistos)} avisos", file=sys.stderr)
