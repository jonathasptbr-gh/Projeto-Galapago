/**
 * MA4d: a malha 3D das lajes de um chunk (`lajes_montanha`), numa geometria só:
 * topo, quina gasta em volta e corpo que entra no chão. Puro; roda no Worker.
 */
import { TOM_MEDIO } from '../pedra_malha';
import type { MalhaKit } from './kit_rocha';
import type { Laje } from './lajes_montanha';
import { hash2 } from './ruido';

/** As lajes de um chunk: a malha (posições a partir do canto do chunk) e os contornos, que o corpo lê (`alturaDaLajeEm`). */
export interface LoteLajes {
  lajes: Laje[];
  posicoes: Float32Array;
  normais: Int8Array;
  /** RGBA por vértice: o tom que multiplica a cor da rocha. */
  cores: Uint8Array;
  indices: Uint16Array | Uint32Array;
  /** Quantos índices, do primeiro em diante, são as peças grandes dos paredões novos: só elas fazem sombra. */
  blocos?: number;
}

/** Largura e queda (u) da quina gasta. */
const QUINA = 0.075;
/** O tom do pé do corpo, onde ele encontra o chão, e da quina, em vezes o do topo. */
const ESCURO = 0.5;
const CLARO = 1.12;
/** Quanto o musgo puxa cada canal da cor da rocha. */
const MUSGO = [0.62, 0.86, 0.42] as const;

/** O lote com os blocos dos paredões novos na mesma malha. */
export function comBlocos(l: LoteLajes, kit: MalhaKit): LoteLajes {
  const nv = l.posicoes.length / 3, total = nv + kit.pos.length / 3, ng = kit.grandes.length, ni = ng + l.indices.length;
  const posicoes = new Float32Array(total * 3), normais = new Int8Array(total * 4), cores = new Uint8Array(total * 4);
  const indices = total > 65535 ? new Uint32Array(ni + kit.ind.length) : new Uint16Array(ni + kit.ind.length);
  posicoes.set(l.posicoes); posicoes.set(kit.pos, nv * 3);
  normais.set(l.normais); normais.set(kit.nor, nv * 4);
  cores.set(l.cores); cores.set(kit.cor, nv * 4);
  for (let i = 0; i < ng; i++) indices[i] = kit.grandes[i] + nv;
  indices.set(l.indices, ng);
  for (let i = 0; i < kit.ind.length; i++) indices[ni + i] = kit.ind[i] + nv;
  return { lajes: l.lajes, posicoes, normais, cores, indices, blocos: ng };
}

export function malhaDasLajes(lajes: Laje[], x0: number, z0: number): LoteLajes {
  let nv = 0, ni = 0;
  for (const l of lajes) { const n = l.borda.length / 2; nv += 1 + 9 * n; ni += 15 * n; }
  const posicoes = new Float32Array(nv * 3), normais = new Int8Array(nv * 4), cores = new Uint8Array(nv * 4), indices = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  const ponto = (x: number, y: number, z: number, nx: number, ny: number, nz: number, tom: number, musgo: number): number => {
    posicoes.set([x - x0, y, z - z0], v * 3);
    const l = Math.hypot(nx, ny, nz) || 1;
    normais.set([Math.round((nx / l) * 127), Math.round((ny / l) * 127), Math.round((nz / l) * 127), 0], v * 4);
    for (let c = 0; c < 3; c++) cores[v * 4 + c] = Math.min(255, Math.round(255 * TOM_MEDIO * tom * (1 - musgo + musgo * MUSGO[c])));
    cores[v * 4 + 3] = 255;
    return v++;
  };
  for (const l of lajes) {
    const { borda: p, a, b, c } = l, n = p.length / 2, f = Math.hypot(1, a, b), un = [-a / f, 1 / f, -b / f] as const;
    const tom = 0.86 + 0.3 * l.tom, y = (x: number, z: number): number => a * x + b * z + c;
    const verde = (x: number, z: number): number => l.musgo * (0.35 + 0.65 * hash2(Math.floor(x * 1.7), Math.floor(z * 1.7), 66211));
    // De dentro para fora: o topo recuado, a quina e o corpo, ao longo da normal.
    const meio = ponto(l.x, y(l.x, l.z), l.z, ...un, tom * 1.03, verde(l.x, l.z));
    const topo: number[] = [], recuo: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const x = p[2 * i], z = p[2 * i + 1], d = Math.hypot(x - l.x, z - l.z) || 1, r = 1 - Math.min(0.3, (QUINA * (0.7 + 1.1 * hash2(i, Math.floor(l.x * 8), 66223))) / d);
      const q: [number, number] = [l.x + (x - l.x) * r, l.z + (z - l.z) * r];
      recuo.push(q);
      topo.push(ponto(q[0], y(q[0], q[1]), q[1], ...un, tom * (0.94 + 0.12 * hash2(i, Math.floor(l.z * 8), 66227)), verde(q[0], q[1])));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      indices.set([meio, topo[j], topo[i]], k); k += 3;
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], [ra, rb] = [recuo[i], recuo[j]];
      // Para fora no plano da laje: a aresta × a normal do topo.
      const ex = bx - ax, ez = bz - az, ey = a * ex + b * ez, le = Math.hypot(ex, ey, ez) || 1;
      const ox = (ey * un[2] - ez * un[1]) / -le, oy = (ez * un[0] - ex * un[2]) / -le, oz = (ex * un[1] - ey * un[0]) / -le;
      const desce = QUINA * 0.75, fundo = (x: number, z: number, d: number): [number, number, number] => [x - un[0] * d, y(x, z) - un[1] * d, z - un[2] * d];
      const A = fundo(ax, az, desce), B = fundo(bx, bz, desce), qn = [un[0] + ox, un[1] + oy, un[2] + oz] as const, m = 0.6 * verde(ax, az);
      const q0 = ponto(ra[0], y(ra[0], ra[1]), ra[1], ...qn, tom * CLARO, m), q1 = ponto(rb[0], y(rb[0], rb[1]), rb[1], ...qn, tom * CLARO, m);
      const q2 = ponto(...A, ...qn, tom, m), q3 = ponto(...B, ...qn, tom, m);
      indices.set([q0, q1, q2, q1, q3, q2], k); k += 6;
      const s0 = ponto(...A, ox, oy, oz, tom * 0.92, 0), s1 = ponto(...B, ox, oy, oz, tom * 0.92, 0);
      const C = fundo(ax, az, Math.max(desce, l.fundo[i])), D = fundo(bx, bz, Math.max(desce, l.fundo[j]));
      const s2 = ponto(...C, ox, oy, oz, tom * ESCURO, 0), s3 = ponto(...D, ox, oy, oz, tom * ESCURO, 0);
      indices.set([s0, s1, s2, s1, s3, s2], k); k += 6;
    }
  }
  return { lajes, posicoes, normais, cores, indices };
}
