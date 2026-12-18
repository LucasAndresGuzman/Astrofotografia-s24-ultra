// sha256.js — SHA-256 por trozos (G1).
// SPDX-License-Identifier: GPL-3.0-or-later
//
// crypto.subtle.digest() solo calcula de un ArrayBuffer entero. Para comprobar los catálogos
// (77 MB) mientras se descargan, sin tenerlos dos veces en memoria, hace falta ir trozo a
// trozo:
//   const h = new Sha256(); h.update(trozo); …; h.hex()   → 64 cifras hexadecimales

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export class Sha256 {
  #h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  #w = new Uint32Array(64);
  #bloque = new Uint8Array(64);   // lo que queda de un bloque a medias
  #enBloque = 0;
  #total = 0;                     // bytes vistos
  #hecho = false;

  /** Añade bytes (Uint8Array o ArrayBuffer). */
  update(datos) {
    if (this.#hecho) throw new Error('Sha256: ya se calculó');
    const d = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
    this.#total += d.length;
    let i = 0;
    if (this.#enBloque) {
      const n = Math.min(64 - this.#enBloque, d.length);
      this.#bloque.set(d.subarray(0, n), this.#enBloque);
      this.#enBloque += n; i = n;
      if (this.#enBloque < 64) return this;
      this.#comprimir(this.#bloque, 0);
      this.#enBloque = 0;
    }
    for (; i + 64 <= d.length; i += 64) this.#comprimir(d, i);
    if (i < d.length) { this.#bloque.set(d.subarray(i)); this.#enBloque = d.length - i; }
    return this;
  }

  /** El resumen en hexadecimal; después ya no se puede añadir más. */
  hex() {
    if (!this.#hecho) {
      const bits = this.#total * 8;
      const relleno = new Uint8Array(((this.#enBloque < 56 ? 56 : 120) - this.#enBloque) + 8);
      relleno[0] = 0x80;
      const v = new DataView(relleno.buffer);
      v.setUint32(relleno.length - 8, Math.floor(bits / 2 ** 32));
      v.setUint32(relleno.length - 4, bits >>> 0);
      const total = this.#total;
      this.update(relleno);
      this.#total = total;
      this.#hecho = true;
    }
    return [...this.#h].map((x) => x.toString(16).padStart(8, '0')).join('');
  }

  #comprimir(d, o) {
    const w = this.#w, h = this.#h;
    for (let t = 0; t < 16; t++, o += 4) w[t] = (d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3];
    for (let t = 16; t < 64; t++) {
      const a = w[t - 15], b = w[t - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let [a, b, c, e0, e, f, g, hh] = h;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (e0 + t1) | 0; e0 = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += e0; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
}
