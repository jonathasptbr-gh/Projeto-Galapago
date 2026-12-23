import type { MalhaPedra } from '../../src/sim/pedra_malha';
import { comporGiroY, comporInclinado } from '../../src/sim/flora_plano';
import type { PedraDaMontanha } from '../../src/sim/mapa/pedras_montanha';

/** A fração do volume da rocha que fica fora do chão: colunas de `passo` u, e em cada uma os trechos dentro da malha (as peças se cruzam). */
export function foraDoChao(p: PedraDaMontanha & { largo?: number }, malha: MalhaPedra, chao: (x: number, z: number) => number, passo = 0.12): number {
  const m = new Float32Array(16), sx = p.largo ?? p.escala, sy = p.escala * p.alto, y = chao(p.x, p.z) - p.afunda;
  if (p.inclina) comporInclinado(m, 0, p.x, y, p.z, p.giro, p.inclina[0], p.inclina[1], p.inclina[2], sx, sy, p.escala);
  else comporGiroY(m, 0, p.x, y, p.z, p.giro, sx, sy, p.escala);
  const colunas = new Map<string, Array<[number, number]>>(), v = malha.v;
  for (let t = 0; t < v.length; t += 9) {
    const q = [0, 3, 6].map((k) => { const [a, b, c] = [v[t + k], v[t + k + 1], v[t + k + 2]]; return [0, 1, 2].map((i) => m[i] * a + m[4 + i] * b + m[8 + i] * c + m[12 + i]); });
    const [A, B, C] = q, area = (B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0]);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.ceil(Math.min(A[0], B[0], C[0]) / passo), x1 = Math.floor(Math.max(A[0], B[0], C[0]) / passo);
    const z0 = Math.ceil(Math.min(A[2], B[2], C[2]) / passo), z1 = Math.floor(Math.max(A[2], B[2], C[2]) / passo);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const x = i * passo + 1e-5, z = k * passo + 1.7e-5;
      const b = ((x - A[0]) * (C[2] - A[2]) - (z - A[2]) * (C[0] - A[0])) / area, c = ((B[0] - A[0]) * (z - A[2]) - (B[2] - A[2]) * (x - A[0])) / area;
      if (b < 0 || c < 0 || b + c > 1) continue;
      const chave = `${i},${k}`;
      if (!colunas.has(chave)) colunas.set(chave, []);
      colunas.get(chave)!.push([A[1] + b * (B[1] - A[1]) + c * (C[1] - A[1]), Math.sign(area)]);
    }
  }
  let todo = 0, fora = 0;
  for (const [chave, l] of colunas) {
    const [i, k] = chave.split(',').map(Number), h = chao(i * passo, k * passo);
    l.sort((a, b) => b[0] - a[0]);
    const topo = l[0][1];
    let n = 0;
    for (let j = 0; j + 1 < l.length; j++) {
      n += l[j][1] * topo;
      if (n <= 0) continue;
      todo += l[j][0] - l[j + 1][0];
      fora += Math.max(0, l[j][0] - Math.max(h, l[j + 1][0]));
    }
  }
  return todo > 0 ? fora / todo : 0;
}
