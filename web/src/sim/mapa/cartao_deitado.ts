/**
 * Acrescenta a `out` a matriz 4×4 de uma peça solta sobre o chão, com o "para
 * cima" dela na normal da encosta (gradiente `gx`, `gz`) e girada nela.
 */
export function matrizDeitada(
  out: number[], x: number, y: number, z: number, giro: number,
  sx: number, sy: number, sz: number, gx: number, gz: number,
): void {
  const l = 1 / Math.sqrt(1 + gx * gx + gz * gz), ny = l, nx = -gx * l, nz = -gz * l;
  // O eixo x girado no plano e posto rente ao chão; o z fecha a base.
  const c = Math.cos(giro), s = Math.sin(giro), d = c * nx + s * nz;
  let ax = c - nx * d, ay = -ny * d, az = s - nz * d;
  const la = Math.hypot(ax, ay, az);
  ax /= la; ay /= la; az /= la;
  const bx = ay * nz - az * ny, by = az * nx - ax * nz, bz = ax * ny - ay * nx;
  out.push(ax * sx, ay * sx, az * sx, 0, nx * sy, ny * sy, nz * sy, 0, bx * sz, by * sz, bz * sz, 0, x, y, z, 1);
}
