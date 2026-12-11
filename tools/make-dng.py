#!/usr/bin/env python3
"""Genera un DNG sintético mínimo (Bayer RGGB, 16 bits sin comprimir) con estrellas.

Sirve para probar LibRaw sin depender de fotos reales. Escribe además un JSON con los
valores esperados (tamaño, patrón, niveles y algunos píxeles) para comparar.

  tools/make-dng.py SALIDA.dng [--json esperado.json]
"""
import argparse, json, struct
import numpy as np

W, H = 512, 384
BLACK, WHITE = 256, 16383          # sensor de 14 bits, como el S24 Ultra en RAW


def imagen():
    rng = np.random.default_rng(7)
    y, x = np.mgrid[0:H, 0:W]
    img = np.full((H, W), 1000.0)
    for _ in range(40):
        cx, cy = rng.uniform(10, W - 10), rng.uniform(10, H - 10)
        amp, s = rng.uniform(500, 12000), rng.uniform(1.0, 2.5)
        img += amp * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s))
    # tinte de color según el filtro Bayer RGGB (R algo más bajo, B más bajo)
    img[0::2, 0::2] *= 0.8
    img[1::2, 1::2] *= 0.6
    img += rng.normal(0, 8, img.shape)
    return np.clip(img + BLACK, 0, WHITE).astype("<u2")


def tiff(px):
    """TIFF/DNG little-endian con un único IFD; los datos van al final."""
    data = px.tobytes()
    ent = []                                   # (tag, tipo, valores)
    S, L, B, A, R, SR = 3, 4, 1, 2, 5, 10      # SHORT LONG BYTE ASCII RATIONAL SRATIONAL
    ent += [(254, L, [0]), (256, L, [W]), (257, L, [H]), (258, S, [16]), (259, S, [1]),
            (262, S, [32803]), (271, A, b"Prueba\0"), (272, A, b"DNG sintetico\0"),
            (273, L, [0]), (274, S, [1]), (277, S, [1]), (278, L, [H]),
            (279, L, [len(data)]), (284, S, [1]),
            (33421, S, [2, 2]), (33422, B, [0, 1, 1, 2]),
            (50706, B, [1, 4, 0, 0]), (50708, A, b"Prueba DNG sintetico\0"),
            (50714, L, [BLACK]), (50717, L, [WHITE]),
            (50721, SR, [(1, 1), (0, 1), (0, 1), (0, 1), (1, 1), (0, 1), (0, 1), (0, 1), (1, 1)]),
            (50728, R, [(1, 1), (1, 1), (1, 1)]), (50778, S, [21])]
    ent.sort()
    tam = {B: 1, A: 1, S: 2, L: 4, R: 8, SR: 8}
    ifd_off = 8
    extra_off = ifd_off + 2 + 12 * len(ent) + 4
    extra = b""
    cuerpo = b""
    pend_strip = None

    def empaqueta(t, v):
        if t == A:
            return bytes(v)
        if t == B:
            return bytes(v)
        if t == S:
            return struct.pack(f"<{len(v)}H", *v)
        if t == L:
            return struct.pack(f"<{len(v)}I", *v)
        f = "i" if t == SR else "I"
        return b"".join(struct.pack(f"<{f}{f}", a, b) for a, b in v)

    for tag, t, v in ent:
        raw = empaqueta(t, v)
        n = len(v)
        if len(raw) <= 4:
            if tag == 273:
                pend_strip = len(cuerpo) + 8
            cuerpo += struct.pack("<HHI", tag, t, n) + raw.ljust(4, b"\0")
        else:
            cuerpo += struct.pack("<HHII", tag, t, n, extra_off + len(extra))
            extra += raw + (b"\0" if len(raw) % 2 else b"")
    data_off = extra_off + len(extra)
    head = b"II*\0" + struct.pack("<I", ifd_off)
    ifd = struct.pack("<H", len(ent)) + cuerpo + struct.pack("<I", 0)
    ifd = bytearray(ifd)
    struct.pack_into("<I", ifd, 2 + pend_strip, data_off)  # StripOffsets real
    return head + bytes(ifd) + extra + data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("salida")
    ap.add_argument("--json")
    a = ap.parse_args()
    px = imagen()
    open(a.salida, "wb").write(tiff(px))
    esperado = {
        "width": W, "height": H, "black": BLACK, "maximum": WHITE, "cdesc": "RGBG",
        "pattern": "RGGB", "sum": int(px.astype(np.int64).sum()),
        "pixels": {f"{y},{x}": int(px[y, x]) for y, x in
                   [(0, 0), (0, 1), (1, 0), (1, 1), (100, 200), (H - 1, W - 1)]},
    }
    if a.json:
        json.dump(esperado, open(a.json, "w"), indent=1)
    print(json.dumps({k: esperado[k] for k in ("width", "height", "sum")}))


if __name__ == "__main__":
    main()
