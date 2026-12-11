#!/usr/bin/env python3
"""Auditoría del prefijo de dependencias Android (bloque B9).

Para cada biblioteca estática del prefijo comprueba arquitectura (todos los objetos deben
ser AArch64) y tamaño. Para cada paquete pkg-config enlaza TODAS sus bibliotecas propias
(--whole-archive) en una .so de Android con --no-undefined: cualquier símbolo que nadie
aporte, o código compilado sin -fPIC, aparece como error. Escribe un informe Markdown.

  tools/auditar-prefijo.py [--informe build/auditoria/informe.md]
Sale con código 1 si hay símbolos sin resolver o bibliotecas de otra arquitectura.
"""
import argparse, os, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ABI = "arm64-v8a"
PREFIX = ROOT / "native/deps/prefix" / ABI
LIB = PREFIX / "lib"
NDK = Path(os.environ.get("ANDROID_NDK_HOME", "/opt/android-sdk/ndk/27.3.13750724"))
TC = NDK / "toolchains/llvm/prebuilt/linux-x86_64/bin"
API = 29
CXX = TC / f"aarch64-linux-android{API}-clang++"
OUT = ROOT / "build/auditoria"
# Bibliotecas del sistema Android y del NDK que la app tendrá siempre disponibles.
SISTEMA = ["-lc++_static", "-lc++abi", "-fopenmp", "-static-openmp",
           "-llog", "-lz", "-lm", "-ldl"]
# Paquetes que existen en el prefijo pero Siril no usa (se auditan igual, sin bloquear).
NO_USADOS = {"girepository-2.0", "libpcre2-posix", "gmodule-export-2.0",
             "gmodule-no-export-2.0", "libraw_r"}
# Bibliotecas sin .pc propio que Siril enlaza a mano.
EXTRA = {"fftw3f_omp": ["fftw3f_omp", "fftw3f"], "fftw3f_threads": ["fftw3f_threads", "fftw3f"]}


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def pkg(*args):
    env = dict(os.environ, PKG_CONFIG_LIBDIR=f"{LIB}/pkgconfig", PKG_CONFIG_PATH="")
    r = sh(["pkg-config", *args], env=env)
    if r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.split()


def archivo_de(nombre, dirs):
    for d in dirs:
        p = Path(d) / f"lib{nombre}.a"
        if p.exists():
            return p
    return None


def auditar_archivo(a):
    r = sh([str(TC / "llvm-readelf"), "-h", str(a)])
    maq = re.findall(r"Machine:\s+(.*)", r.stdout)
    otros = [m for m in maq if "AArch64" not in m]
    miembros = len(sh([str(TC / "llvm-ar"), "t", str(a)]).stdout.split())
    return {"objetos": miembros, "elf": len(maq), "otros": otros, "kb": a.stat().st_size // 1024}


def enlazar(nombre, propias, resto):
    """Enlaza las bibliotecas propias completas en una .so; devuelve (indefinidos, otros errores)."""
    OUT.mkdir(parents=True, exist_ok=True)
    so = OUT / f"lib{nombre}-completa.so"
    cmd = [str(CXX), "-shared", "-o", str(so), "-Wl,--no-undefined", "-Wl,--error-limit=0",
           "-Wl,-z,max-page-size=16384",
           "-Wl,--whole-archive", *map(str, propias), "-Wl,--no-whole-archive",
           *resto, *SISTEMA]
    r = sh(cmd)
    indef = sorted(set(re.findall(r"undefined symbol: (.+)", r.stderr)))
    otros = [l.strip() for l in r.stderr.splitlines()
             if "error:" in l and "undefined symbol" not in l and "linker command failed" not in l]
    kb = so.stat().st_size // 1024 if so.exists() and r.returncode == 0 else None
    return indef, otros, kb


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--informe", default=str(OUT / "informe.md"))
    a = ap.parse_args()
    dirs = [LIB, LIB / "opencv4/3rdparty"]
    fallos = 0
    lineas = ["# Auditoría del prefijo Android", "",
              f"Prefijo: `native/deps/prefix/{ABI}` · NDK r27d · API {API}", "",
              "## Bibliotecas estáticas", "",
              "| Biblioteca | Objetos | Tamaño | Arquitectura |", "|---|---:|---:|---|"]
    archivos = sorted(p for d in dirs for p in Path(d).glob("*.a"))
    total = 0
    for f in archivos:
        info = auditar_archivo(f)
        total += info["kb"]
        ok = not info["otros"] and info["elf"] > 0
        fallos += not ok
        arq = "AArch64" if ok else f"**{', '.join(set(info['otros'])) or 'sin ELF'}**"
        lineas.append(f"| `{f.relative_to(LIB)}` | {info['objetos']} | {info['kb']/1024:.1f} MB | {arq} |")
    lineas += ["", f"{len(archivos)} bibliotecas, {total/1024:.0f} MB en total (con símbolos de depuración).", "",
               "## Símbolos sin resolver por paquete", "",
               "Cada paquete se enlaza completo (`--whole-archive`) en una `.so` con `--no-undefined`,",
               "junto con sus dependencias (`pkg-config --static`) y las bibliotecas de Android",
               "(libc, libm, libdl, liblog, libz, libc++ y OpenMP estáticos).", "",
               "| Paquete | Usa Siril | Resultado | .so completa |", "|---|---|---|---:|"]
    detalles = []
    paquetes = sorted(p.stem for p in (LIB / "pkgconfig").glob("*.pc") if p.stem != "zlib")
    casos = []
    for p in paquetes:
        # Solo la línea "Libs:" del propio .pc: "pkg-config --libs" añadiría también las
        # bibliotecas de los paquetes de Requires (p. ej. harfbuzz dentro de harfbuzz-subset),
        # y cargarlas completas dos veces daría símbolos duplicados falsos.
        texto = (LIB / "pkgconfig" / f"{p}.pc").read_text()
        libs_line = next((l for l in texto.splitlines() if l.startswith("Libs:")), "")
        libs_propias = re.findall(r"(?:^|\s)-l(\S+)", libs_line)
        casos.append((p, libs_propias, pkg("--static", "--libs", p)))
    for n, libs in EXTRA.items():
        casos.append((n, libs[:1], ["-L" + str(LIB)] + [f"-l{x}" for x in libs[1:]]))
    for p, libs_propias, resto in casos:
        propias = [archivo_de(l, dirs) for l in libs_propias]
        propias = list(dict.fromkeys(x for x in propias if x))   # sin repetir (glib lista -lintl dos veces)
        if not propias:
            lineas.append(f"| `{p}` | — | sin bibliotecas propias | — |")
            continue
        indef, otros, kb = enlazar(p, propias, resto)
        usa = "no" if p in NO_USADOS else "sí"
        if not indef and not otros:
            res = "✅ todo resuelto"
        else:
            res = f"❌ {len(indef)} sin resolver" + (f", {len(otros)} otros errores" if otros else "")
            if usa == "sí":
                fallos += 1
            detalles += [f"### {p}", "", "```", *indef[:40], *otros[:20], "```", ""]
        lineas.append(f"| `{p}` | {usa} | {res} | {f'{kb/1024:.1f} MB' if kb else '—'} |")
    if detalles:
        lineas += ["", "## Detalle de errores", "", *detalles]
    lineas += ["", f"**Resultado: {'OK, sin símbolos pendientes' if not fallos else f'{fallos} problemas'}**"]
    Path(a.informe).parent.mkdir(parents=True, exist_ok=True)
    Path(a.informe).write_text("\n".join(lineas) + "\n")
    print("\n".join(lineas))
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
