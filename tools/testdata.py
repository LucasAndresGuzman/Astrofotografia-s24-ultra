#!/usr/bin/env python3
"""Datos de prueba sintéticos y métricas de referencia (bloque A4).

Genera N tomas RGB de un campo estelar con nebulosa, cada una desplazada y girada,
con ruido gaussiano y píxeles calientes fijos del sensor. También guarda la imagen
"verdadera" sin ruido en el marco de la toma 1 (la referencia), para medir la calidad
del apilado con números.

Uso:
  tools/testdata.py generate SALIDA [--n 20] [--seed 42]
  tools/testdata.py escena ESCENA.txt META.json [--n 20] [--seed 42]   (para generar-tomas.c)
  tools/testdata.py metrics VERDAD.fits TOMA_REF.fits APILADO.fits [--json salida.json]
                    [--meta meta.json] [--seq light_.seq] [--preview vista.png]

Solo necesita numpy (y Pillow para la vista previa opcional).
"""
import argparse, json, math, sys
import numpy as np

W, H = 1200, 800
MARGIN = 80            # borde excluido en las métricas (desplazamiento + giro)

# ---------------------------------------------------------------- FITS mínimo
def write_fits(path, img):
    """img: float32 (C,H,W) o (H,W), valores 0..1. Filas en orden natural de numpy."""
    img = np.asarray(img, dtype=">f4")
    axes = img.shape[::-1]
    cards = ["SIMPLE  =                    T", "BITPIX  =                  -32",
             f"NAXIS   = {len(axes):>20}"]
    cards += [f"NAXIS{i+1:<3}= {n:>20}" for i, n in enumerate(axes)]
    cards += ["BZERO   =                  0.0", "BSCALE  =                  1.0", "END"]
    hdr = "".join(c.ljust(80) for c in cards)
    hdr = hdr.ljust((len(hdr) + 2879) // 2880 * 2880)
    data = img.tobytes()
    data += b"\0" * ((-len(data)) % 2880)
    with open(path, "wb") as f:
        f.write(hdr.encode("ascii") + data)

def read_fits(path):
    """Devuelve float64 (C,H,W) o (H,W) para BITPIX 8/16/32/-32/-64."""
    raw = open(path, "rb").read()
    kv, pos = {}, 0
    while True:
        card = raw[pos:pos + 80].decode("ascii", "replace"); pos += 80
        key = card[:8].strip()
        if key == "END":
            break
        if card[8:10] == "= ":
            val = card[10:].split("/")[0].strip().strip("'").strip()
            kv[key] = val
    pos = (pos + 2879) // 2880 * 2880
    bitpix, naxis = int(kv["BITPIX"]), int(kv["NAXIS"])
    shape = [int(kv[f"NAXIS{i}"]) for i in range(naxis, 0, -1)]
    dt = {8: ">u1", 16: ">i2", 32: ">i4", -32: ">f4", -64: ">f8"}[bitpix]
    n = int(np.prod(shape))
    a = np.frombuffer(raw, dtype=dt, count=n, offset=pos).astype(np.float64).reshape(shape)
    a = a * float(kv.get("BSCALE", 1)) + float(kv.get("BZERO", 0))
    if bitpix > 0:                       # enteros: normalizar a 0..1
        a /= 255.0 if bitpix == 8 else 65535.0
    return a

# ---------------------------------------------------------------- escena
def make_scene(rng):
    stars = []
    for _ in range(450):
        stars.append(dict(x=rng.uniform(-150, W + 150), y=rng.uniform(-150, H + 150),
                          f=0.9 * rng.random() ** 5 + 0.03, s=rng.uniform(1.1, 1.8),
                          t=rng.random()))
    hot = [(int(rng.uniform(0, W)), int(rng.uniform(0, H))) for _ in range(40)]
    return stars, hot

def render(stars, dx, dy, th):
    """Escena sin ruido vista desde una toma desplazada (dx,dy) y girada th radianes."""
    cx, cy = W / 2, H / 2
    co, si = math.cos(th), math.sin(th)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    u = co * (xx - cx) - si * (yy - cy) + cx + dx      # coordenadas del cielo
    v = si * (xx - cx) + co * (yy - cy) + cy + dy
    n1 = np.exp(-(((u - 560) / 170) ** 2 + ((v - 380) / 110) ** 2))
    n2 = np.exp(-(((u - 690) / 90) ** 2 + ((v - 430) / 140) ** 2))
    bg = 0.07 + 0.03 * yy / H
    img = np.stack([bg + .07 * n1 + .02 * n2, bg + .02 * n1 + .03 * n2, bg + .03 * n1 + .07 * n2])
    for s in stars:                                    # cielo -> toma (inversa)
        a, b = s["x"] - cx - dx, s["y"] - cy - dy
        px, py = co * a + si * b + cx, -si * a + co * b + cy
        x0, x1 = int(px) - 7, int(px) + 8
        y0, y1 = int(py) - 7, int(py) + 8
        if x1 < 0 or y1 < 0 or x0 >= W or y0 >= H:
            continue
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        gy, gx = np.mgrid[y0:y1, x0:x1]
        g = s["f"] * np.exp(-((gx - px) ** 2 + (gy - py) ** 2) / (2 * s["s"] ** 2))
        col = (1.0, 0.9 + 0.1 * s["t"], 0.8 + 0.3 * s["t"])
        for c in range(3):
            img[c, y0:y1, x0:x1] += g * col[c]
    return img

def generate(out, n, seed):
    import os
    os.makedirs(f"{out}/lights", exist_ok=True)
    rng = np.random.default_rng(seed)
    stars, hot = make_scene(rng)
    meta = {"seed": seed, "n": n, "size": [W, H], "noise_sigma": 0.04, "frames": []}
    for k in range(n):
        if k == 0:
            dx = dy = th = 0.0
        else:
            dx, dy = rng.uniform(-35, 35), rng.uniform(-25, 25)
            th = math.radians(rng.uniform(-1.2, 1.2))
        clean = render(stars, dx, dy, th)
        if k == 0:
            write_fits(f"{out}/truth.fits", clean.astype(np.float32))
        noisy = clean + rng.normal(0, 0.04, clean.shape)
        for (x, y) in hot:
            noisy[:, y, x] = 1.0
        write_fits(f"{out}/lights/light_{k+1:03d}.fits", np.clip(noisy, 0, 1).astype(np.float32))
        meta["frames"].append({"file": f"light_{k+1:03d}.fits", "dx": round(dx, 2),
                               "dy": round(dy, 2), "rot_deg": round(math.degrees(th), 3)})
    meta["hot_pixels"] = hot
    json.dump(meta, open(f"{out}/meta.json", "w"), indent=1)
    print(f"{n} tomas en {out}/lights, verdad en {out}/truth.fits")

def escena(txt_p, meta_p, n, seed):
    """Escena para native/runtime/generar-tomas.c (C4): las tomas se generan en el teléfono.
    Mismo modelo que generate(); el ruido lo pone el programa en C con su propio generador."""
    rng = np.random.default_rng(seed)
    stars, hot = make_scene(rng)
    frames = [(0.0, 0.0, 0.0)] + [(round(rng.uniform(-35, 35), 2), round(rng.uniform(-25, 25), 2),
                                   round(rng.uniform(-1.2, 1.2), 3)) for _ in range(n - 1)]
    lines = [f"{W} {H} 0.04 {seed}", str(len(stars))]
    lines += [f"{s['x']!r} {s['y']!r} {s['f']!r} {s['s']!r} {s['t']!r}" for s in stars]
    lines += [str(len(hot))] + [f"{x} {y}" for x, y in hot]
    lines += [str(n)] + [f"{dx} {dy} {math.radians(r)!r}" for dx, dy, r in frames]
    open(txt_p, "w").write("\n".join(lines) + "\n")
    meta = {"seed": seed, "n": n, "size": [W, H], "noise_sigma": 0.04, "hot_pixels": hot,
            "frames": [{"file": f"light_{k+1:03d}.fits", "dx": dx, "dy": dy, "rot_deg": r}
                       for k, (dx, dy, r) in enumerate(frames)]}
    json.dump(meta, open(meta_p, "w"), indent=1)
    print(f"escena de {n} tomas en {txt_p}, movimientos en {meta_p}")

# ---------------------------------------------------------------- métricas
def fit_rms(img, truth):
    """Error RMS tras ajustar img ≈ a·truth + b por canal (el apilado normaliza)."""
    res = []
    for c in range(3):
        t = truth[c, MARGIN:-MARGIN, MARGIN:-MARGIN].ravel()
        y = img[c, MARGIN:-MARGIN, MARGIN:-MARGIN].ravel()
        A = np.vstack([t, np.ones_like(t)]).T
        (a, b), *_ = np.linalg.lstsq(A, y, rcond=None)
        res.append(float(np.sqrt(np.mean((y - (a * t + b)) ** 2)) / a))
    return float(np.mean(res))

def metrics(truth_p, ref_p, stack_p, json_p=None, hot=None):
    truth, ref, st = read_fits(truth_p), read_fits(ref_p), read_fits(stack_p)
    if st.ndim == 2:
        st = np.stack([st] * 3)
    if st.shape != truth.shape:
        sys.exit(f"Tamaños distintos: apilado {st.shape} vs verdad {truth.shape}")
    flipped = False
    if fit_rms(st[:, ::-1, :], truth) < fit_rms(st, truth):   # Siril puede invertir filas
        st, flipped = st[:, ::-1, :], True
    e_ref, e_st = fit_rms(ref, truth), fit_rms(st, truth)
    m = {"rms_single": round(e_ref, 5), "rms_stack": round(e_st, 5),
         "improvement": round(e_ref / e_st, 2), "rows_flipped": flipped}
    if hot:
        lum = st.mean(0)
        med = float(np.median(lum))
        m["hot_pixel_max_excess"] = round(max(float(lum[y, x]) - med for x, y in hot), 4)
    print(json.dumps(m, indent=1))
    if json_p:
        json.dump(m, open(json_p, "w"), indent=1)
    return m

def regcheck(meta_p, seq_p):
    """Compara la alineación guardada por Siril (matrices H del .seq) con los movimientos reales."""
    meta = json.load(open(meta_p)); cx, cy = W / 2, H / 2
    rows = [l.split() for l in open(seq_p) if l.startswith("R")]
    er, et = [], []
    for f, r in zip(meta["frames"], rows):
        i = r.index("H"); a, b, tx, c, d, ty = map(float, r[i + 1:i + 7])
        rot = math.degrees(math.atan2(c, a))
        yc = H - 1 - cy                      # FITS se guarda de abajo arriba
        dxs = tx - cx + (a * cx + b * yc); dys = ty - yc + (c * cx + d * yc)
        er.append(abs(-rot - f["rot_deg"])); et.append(math.hypot(dxs - f["dx"], -dys - f["dy"]))
    return {"frames_registered": len(rows), "max_rot_error_deg": round(max(er), 4),
            "max_shift_error_px": round(max(et), 3)}

def preview(ref_p, stack_p, png_p):
    """Vista previa: mitad izquierda una toma, mitad derecha el apilado, con el mismo estirado."""
    from PIL import Image
    ref, st = read_fits(ref_p), read_fits(stack_p)
    def stretch(x):
        lo, hi = np.percentile(st, 1), np.percentile(st, 99.8)
        y = np.clip((x - lo) / (hi - lo), 0, 1)
        return y ** 0.45
    a, b = stretch(ref), stretch(st)
    a[:, :, W // 2:] = b[:, :, W // 2:]
    a[:, :, W // 2 - 1:W // 2 + 1] = [[[1.0]], [[0.9]], [[0.3]]]
    im = Image.fromarray((a.transpose(1, 2, 0) * 255).astype(np.uint8)).resize((900, 600))
    im.save(png_p, optimize=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    g = sp.add_parser("generate"); g.add_argument("out"); g.add_argument("--n", type=int, default=20)
    g.add_argument("--seed", type=int, default=42)
    e = sp.add_parser("escena"); e.add_argument("txt"); e.add_argument("meta")
    e.add_argument("--n", type=int, default=20); e.add_argument("--seed", type=int, default=42)
    mm = sp.add_parser("metrics"); mm.add_argument("truth"); mm.add_argument("ref"); mm.add_argument("stack")
    mm.add_argument("--json"); mm.add_argument("--meta"); mm.add_argument("--seq")
    mm.add_argument("--preview")
    a = ap.parse_args()
    if a.cmd == "generate":
        generate(a.out, a.n, a.seed)
    elif a.cmd == "escena":
        escena(a.txt, a.meta, a.n, a.seed)
    else:
        hot = json.load(open(a.meta))["hot_pixels"] if a.meta else None
        m = metrics(a.truth, a.ref, a.stack, None, hot)
        if a.seq and a.meta:
            m.update(regcheck(a.meta, a.seq)); print(json.dumps(m, indent=1))
        if a.preview:
            preview(a.ref, a.stack, a.preview)
        if a.json:
            json.dump(m, open(a.json, "w"), indent=1)
