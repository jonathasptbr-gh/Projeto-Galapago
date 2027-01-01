/**
 * ENSAIO: ONDE HÁ FOLHA E ONDE HÁ MADEIRA NA ÁRVORE QUE ARDE. Um mapa em três dimensões da janela, a altura contada do chão de cada
 * coluna. Cada ponto da malha desenhada acende o lugar dele e o que está logo acima, cada vez menos: é dali que a chama nasce, e para
 * cima que ela se estica. R: folhagem, por tufos (uns pegam antes); G: tronco e galhos.
 */
import { sementeDaCelula } from './rng';
import { type CurvaArvore, curvarPonto } from './curva_arvore';

export const VOXEIS_POR_METRO = 2.5;
export const CAMADAS = 40;
/** Quanto a chama se estica acima da folha e da madeira (m). */
const ESTICA = [1.3, 2.2] as const;

export interface ArvoreDesenhada { readonly x: number; readonly z: number; readonly y: number; readonly giro: number; readonly largura: number; readonly altura: number; readonly curva: CurvaArvore | null; readonly folhas: ArrayLike<number> | undefined; readonly madeira: ArrayLike<number> }

const guardados = new WeakMap<object, Float32Array>();
/** Pontos espalhados pelos triângulos da malha, um a cada `vao` unidades dela, no máximo. */
function pontosDaMalha(v: ArrayLike<number>, vao: number): Float32Array {
  const tem = guardados.get(v);
  if (tem) return tem;
  const l: number[] = [], lado = (a: number, b: number): number => Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]);
  for (let t = 0; t + 8 < v.length; t += 9) {
    const n = Math.min(12, Math.max(1, Math.ceil(Math.max(lado(t, t + 3), lado(t + 3, t + 6), lado(t, t + 6)) / vao)));
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      const a = (i + 1 / 3) / n, b = (j + 1 / 3) / n, c = 1 - a - b;
      for (let k = 0; k < 3; k++) l.push(v[t + k] * a + v[t + 3 + k] * b + v[t + 6 + k] * c);
    }
  }
  const p = Float32Array.from(l);
  guardados.set(v, p);
  return p;
}

export class FolhagemEmChamas {
  readonly W: number;
  readonly H: number;
  readonly dados: Uint8Array;
  vez = 0;
  private readonly postas = new Map<string, readonly [number, number, number, number]>();

  constructor(celulas: number, fileiras: number, private readonly origem: readonly [number, number]) {
    this.W = Math.round(celulas * VOXEIS_POR_METRO);
    this.H = Math.round(fileiras * VOXEIS_POR_METRO);
    this.dados = new Uint8Array(this.W * this.H * CAMADAS * 2);
  }

  /** Raio e altura do que está posto: `[raio, de, até, chão]`; `undefined` se a árvore não tem malha. */
  por(x: number, z: number, chaoEm: (x: number, z: number) => number, desenhada: () => ArvoreDesenhada | null): readonly [number, number, number, number] | undefined {
    const nome = `${x},${z}`, tem = this.postas.get(nome);
    if (tem) return tem;
    const d = desenhada();
    if (!d) return undefined;
    this.vez++;
    const V = VOXEIS_POR_METRO, { W, H, dados } = this, c = Math.cos(d.giro), s = Math.sin(d.giro), R = 14, L = 2 * R + 1;
    const ix = Math.round((x - this.origem[0]) * V), iz = Math.round((z - this.origem[1]) * V), chao = new Float32Array(L * L), pe = chaoEm(x, z);
    for (let b = 0; b < L; b++) for (let a = 0; a < L; a++) chao[b * L + a] = chaoEm(this.origem[0] + (ix + a - R + 0.5) / V, this.origem[1] + (iz + b - R + 0.5) / V);
    let raio = 0, de = Infinity, ate = 0;
    const posta = (v: ArrayLike<number>, canal: 0 | 1, curva: CurvaArvore | null): void => {
      const pontos = pontosDaMalha(v, 0.3 / d.largura), soma = new Float32Array(L * L * CAMADAS);
      for (let i = 0; i < pontos.length; i += 3) {
        const p = curva ? curvarPonto([pontos[i], pontos[i + 1], pontos[i + 2]], curva) : [pontos[i], pontos[i + 1], pontos[i + 2]];
        const px = (c * p[0] + s * p[2]) * d.largura, pz = (c * p[2] - s * p[0]) * d.largura, y = d.y + p[1] * d.altura;
        const gx = (d.x + px - this.origem[0]) * V - 0.5 - ix + R, gz = (d.z + pz - this.origem[1]) * V - 0.5 - iz + R, a = Math.floor(gx), b = Math.floor(gz);
        if (a < 0 || b < 0 || a >= L - 1 || b >= L - 1) continue;
        const gy = (y - chao[b * L + a]) * V - 0.5, k = Math.floor(gy), u = gx - a, w = gz - b, t = gy - k;
        if (k < 0 || k >= CAMADAS - 1) continue;
        raio = Math.max(raio, Math.hypot(px, pz)); de = Math.min(de, y); ate = Math.max(ate, y);
        for (let e = 0; e < 8; e++) { const ea = e & 1, eb = (e >> 1) & 1, ek = e >> 2; soma[((k + ek) * L + b + eb) * L + a + ea] += (ea ? u : 1 - u) * (eb ? w : 1 - w) * (ek ? t : 1 - t); }
      }
      let total = 0, n = 0;
      for (const q of soma) if (q > 0.05) { total += q; n++; }
      const cheia = ((canal ? 0.7 : 0.45) * total) / Math.max(1, n), desce = 1 / (ESTICA[canal] * V);
      // A chama lambe por fora da folha: cada uma acende também o que está ao lado dela, menos.
      const acesa = (a: number, b: number, k: number): number => (a < 0 || b < 0 || a >= L || b >= L ? 0 : Math.min(1, soma[(k * L + b) * L + a] / cheia));
      const emVolta = (a: number, b: number, k: number): number => Math.max(acesa(a, b, k), 0.75 * Math.max(acesa(a - 1, b, k), acesa(a + 1, b, k), acesa(a, b - 1, k), acesa(a, b + 1, k)), 0.5 * Math.max(acesa(a - 1, b - 1, k), acesa(a + 1, b - 1, k), acesa(a - 1, b + 1, k), acesa(a + 1, b + 1, k)));
      for (let b = 0; b < L; b++) for (let a = 0; a < L; a++) {
        const X = ix + a - R, Z = iz + b - R;
        if (X < 0 || Z < 0 || X >= W || Z >= H) continue;
        let alta = 0;
        for (let k = 0; k < CAMADAS; k++) {
          let q = canal ? acesa(a, b, k) : emVolta(a, b, k);
          // Os tufos pegam um a um: o mais seco acende antes e o último quase não arde.
          if (!canal && q > 0) q *= 0.3 + (0.7 * sementeDaCelula(Math.floor(X / 3), Math.floor(Z / 3), 400 + Math.floor(k / 3))) / 4294967296;
          alta = Math.max(q, alta - desce);
          const o = ((k * H + Z) * W + X) * 2 + canal;
          dados[o] = Math.max(dados[o], alta * 255);
        }
      }
    };
    if (d.folhas) posta(d.folhas, 0, d.curva && { ...d.curva, comprimento: -Math.abs(d.curva.comprimento) });
    posta(d.madeira, 1, d.curva);
    const r = [raio, de, ate, pe] as const;
    this.postas.set(nome, r);
    return r;
  }
}
