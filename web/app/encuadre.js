// encuadre.js — la cuenta del visor (E9): qué parte de la imagen se ve y a qué tamaño.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Sin DOM, para probarla en Node. La imagen (la vista previa, de ancho×alto píxeles) se dibuja
// con su esquina superior izquierda en (x, y) del marco y `escala` píxeles CSS por píxel de la
// vista previa. Reglas:
//   - la escala va de «ajustada» (la imagen entera cabe en el marco) a ZOOM_MAX del original;
//   - si la imagen es más pequeña que el marco en un eje, se centra en ese eje; si es más
//     grande, no se puede arrastrar hasta dejar hueco;
//   - al hacer zoom, el punto de la imagen bajo los dedos (o el puntero) no se mueve.
// El porcentaje es respecto al resultado original y a píxeles del dispositivo: 100 % es un
// píxel del resultado por píxel de la pantalla (la vista previa puede ser más pequeña que el
// resultado: `factor` = ancho de la vista previa / ancho del resultado).

export const ZOOM_MAX = 8;   // 800 %
export const DOBLE_TOQUE_MS = 350;
export const DOBLE_TOQUE_PX = 30;

/** ¿Es `toque` ({x, y, t}) el segundo de un doble toque después de `anterior`? Cerca en el
 *  tiempo y en el sitio. */
export function esDobleToque(anterior, toque) {
  return Boolean(anterior) && toque.t - anterior.t < DOBLE_TOQUE_MS &&
    Math.hypot(toque.x - anterior.x, toque.y - anterior.y) < DOBLE_TOQUE_PX;
}

export class Encuadre {
  /** @param {{ancho:number, alto:number, factor?:number, dpr?:number}} imagen */
  constructor({ ancho, alto, factor = 1, dpr = 1 }) {
    Object.assign(this, { ancho, alto, factor, dpr, marcoAncho: 0, marcoAlto: 0, escala: 1, x: 0, y: 0 });
  }

  /** Escala con la imagen entera dentro del marco. */
  get minimo() {
    if (!this.marcoAncho || !this.marcoAlto) return 1;
    return Math.min(this.marcoAncho / this.ancho, this.marcoAlto / this.alto);
  }

  /** Escala de 100 %: un píxel del resultado por píxel del dispositivo. */
  get unoAUno() { return 1 / (this.factor * this.dpr); }

  get maximo() { return Math.max(this.minimo, ZOOM_MAX * this.unoAUno); }

  /** Zoom en % del resultado original (100 = 1:1). */
  get porcentaje() { return this.escala / this.unoAUno * 100; }

  get ajustada() { return this.escala <= this.minimo * 1.001; }

  /** Cambia el tamaño del marco. Si estaba ajustada, sigue ajustada; si no, conserva el
   *  punto del centro. */
  marco(ancho, alto) {
    const estaba = this.ajustada || !this.marcoAncho;
    const [cx, cy] = [this.marcoAncho / 2, this.marcoAlto / 2];
    const centro = this.aImagen(cx, cy);
    this.marcoAncho = ancho;
    this.marcoAlto = alto;
    if (estaba) return this.ajustar();
    this.x = ancho / 2 - centro[0] * this.escala;
    this.y = alto / 2 - centro[1] * this.escala;
    return this.limitar();
  }

  ajustar() {
    this.escala = this.minimo;
    return this.limitar();
  }

  /** Punto de la imagen (en píxeles de la vista previa) bajo el punto (px, py) del marco. */
  aImagen(px, py) { return [(px - this.x) / this.escala, (py - this.y) / this.escala]; }

  /** Pone la escala `s` dejando el punto (px, py) del marco sobre el mismo punto de la imagen. */
  zoomEn(s, px = this.marcoAncho / 2, py = this.marcoAlto / 2) {
    const [ix, iy] = this.aImagen(px, py);
    return this.colocar(s, ix, iy, px, py);
  }

  /** Escala `s` con el punto (ix, iy) de la imagen en el punto (px, py) del marco (pellizco:
   *  el punto que estaba entre los dedos sigue entre los dedos aunque se muevan). */
  colocar(s, ix, iy, px, py) {
    this.escala = Math.min(this.maximo, Math.max(this.minimo, s));
    this.x = px - ix * this.escala;
    this.y = py - iy * this.escala;
    return this.limitar();
  }

  mover(dx, dy) {
    this.x += dx;
    this.y += dy;
    return this.limitar();
  }

  /** Doble toque: de ajustada a 100 % (o al doble, si 100 % se ve más pequeño) en ese punto;
   *  si no estaba ajustada, vuelve a ajustada. */
  alternar(px, py) {
    if (!this.ajustada) return this.ajustar();
    return this.zoomEn(Math.max(this.unoAUno, this.minimo * 2), px, py);
  }

  limitar() {
    this.escala = Math.min(this.maximo, Math.max(this.minimo, this.escala));
    const eje = (pos, lado, marco) => {
      const tam = lado * this.escala;
      if (tam <= marco) return (marco - tam) / 2;
      return Math.min(0, Math.max(marco - tam, pos));
    };
    this.x = eje(this.x, this.ancho, this.marcoAncho);
    this.y = eje(this.y, this.alto, this.marcoAlto);
    return this;
  }
}
