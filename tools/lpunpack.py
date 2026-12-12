# lpunpack.py — Extrae particiones lógicas de una partición "super" de Android (formato LP).
# SPDX-License-Identifier: GPL-3.0-or-later
# Formato LP (liblp de AOSP): geometría en super+4096, metadatos en super+12288; cada partición
# es una lista de extents lineales (sectores de 512 bytes desde el inicio de "super").
# Uso: lpunpack.py IMAGEN OFFSET_SUPER_EN_BYTES CARPETA [particion ...]
import struct, sys
img, super_off, outdir = sys.argv[1], int(sys.argv[2]), sys.argv[3]
f = open(img, 'rb')
f.seek(super_off + 4096)
magic, = struct.unpack('<I', f.read(4)); assert magic == 0x616c4467, hex(magic)
f.seek(super_off + 4096 + 8192)
h = f.read(256)
magic, major, minor, hsize = struct.unpack('<IHHI', h[:12]); assert magic == 0x414C5030, hex(magic)
tables_size, = struct.unpack('<I', h[44:48])
descs = struct.unpack('<12I', h[80:128])
f.seek(super_off + 4096 + 8192 + hsize); t = f.read(tables_size)
def table(i):
    off, n, sz = descs[3*i:3*i+3]
    return [t[off+k*sz: off+(k+1)*sz] for k in range(n)]
ext = [struct.unpack('<QIQI', e[:24]) for e in table(1)]
for p in table(0):
    name = p[:36].rstrip(b'\0').decode(); attr, fi, ne, gi = struct.unpack('<4I', p[36:52])
    total = sum(ext[i][0] for i in range(fi, fi+ne)) * 512
    print(name, ne, 'extents', total // 2**20, 'MB')
    if total == 0 or (len(sys.argv) > 4 and name not in sys.argv[4:]): continue
    with open(f'{outdir}/{name}.img', 'wb') as o:
        for i in range(fi, fi+ne):
            nsec, ttype, tdata, tsrc = ext[i]
            if ttype == 0:
                f.seek(super_off + tdata*512); left = nsec*512
                while left:
                    b = f.read(min(left, 1 << 24)); o.write(b); left -= len(b)
            else:
                o.seek(nsec*512, 1)
