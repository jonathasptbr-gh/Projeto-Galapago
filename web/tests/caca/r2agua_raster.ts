import type * as THREE from 'three';
/** margem interpolada da malha em pontos de uma grade de 0,25 */
export function raster(geo: THREE.BufferGeometry, ox: number, oz: number, n: number, passo: number) {
  const m = new Float32Array(n * n).fill(-9), y = new Float32Array(n*n).fill(NaN);
  const p = geo.getAttribute('position'), mg = geo.getAttribute('margemAgua'), id = geo.index!;
  for (let t = 0; t < id.count; t += 3) {
    const [a, b, c] = [id.getX(t), id.getX(t + 1), id.getX(t + 2)];
    const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c);
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const i0 = Math.floor((Math.min(ax, bx, cx) - ox) / passo - 0.5), i1 = Math.ceil((Math.max(ax, bx, cx) - ox) / passo);
    const j0 = Math.floor((Math.min(az, bz, cz) - oz) / passo - 0.5), j1 = Math.ceil((Math.max(az, bz, cz) - oz) / passo);
    for (let j = Math.max(0, j0); j < Math.min(n, j1 + 1); j++) for (let i = Math.max(0, i0); i < Math.min(n, i1 + 1); i++) {
      const x = ox + (i + 0.5) * passo, z = oz + (j + 0.5) * passo;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      m[j * n + i] = u * mg.getX(a) + v * mg.getX(b) + w * mg.getX(c);
      y[j*n+i] = u * p.getY(a) + v * p.getY(b) + w * p.getY(c);
    }
  }
  return { m, y };
}
