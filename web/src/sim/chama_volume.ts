/**
 * ENSAIO: O MAPA DO FOGO COM VOLUME. Duas folhas vistas de cima, de meio metro por ponto, dizem onde há fogo em cada coluna do ar: a de
 * baixo (capim, arbusto e tronco: o chão, até onde a chama sobe, o calor) e a da copa (o meio, a meia altura, o calor). O raio da
 * câmera (`chama_volume`) as lê a cada passo. Só lê o fogo.
 */
import { type CampoDaChama, type ChaoDaChama } from './chama';
import { porteDaChama } from './chama_altura';
import type { CorpoEmChamas } from './chama_planta';
import { clamp, smoothstep } from './rng';

/** Pontos do mapa por metro. */
export const POR_METRO = 2;
/** Uma coluna com fogo: centro (x, z), meia largura, de onde a onde ela vai (y). */
export const CAMPOS_DA_CAIXA = 5;
const MAX_CAIXAS = 900;

export class MapaDoVolume {
  readonly largura: number;
  readonly altura: number;
  /** chão, altura da chama, calor, base. */
  readonly baixo: Float32Array;
  /** meio, meia altura, calor, altura da língua. */
  readonly copa: Float32Array;
  readonly caixas = new Float32Array(MAX_CAIXAS * CAMPOS_DA_CAIXA);
  nCaixas = 0;
  temCopa = false;
  /** Muda a cada passo: o desenho sobe de novo. */
  vez = 0;
  private suja: [number, number, number, number] = [0, 0, 0, 0];

  /** As alturas se guardam a partir de `yBase`: números pequenos cabem em 16 bits. */
  constructor(readonly celulas: number, readonly fileiras: number, readonly origem: readonly [number, number], readonly yBase: number) {
    this.largura = celulas * POR_METRO;
    this.altura = fileiras * POR_METRO;
    this.baixo = new Float32Array(this.largura * this.altura * 4);
    this.copa = new Float32Array(this.largura * this.altura * 4);
  }

  encher(campo: CampoDaChama, chao: ChaoDaChama, corpos: readonly CorpoEmChamas[]): void {
    const { largura: W, baixo, copa, yBase, suja, caixas } = this, L = campo.largura, [x0, z0, x1, z1] = campo.caixa;
    for (let z = suja[1]; z < suja[3]; z++) { baixo.fill(0, (z * W + suja[0]) * 4, (z * W + suja[2]) * 4); copa.fill(0, (z * W + suja[0]) * 4, (z * W + suja[2]) * 4); }
    this.nCaixas = 0;
    this.temCopa = false;
    this.vez++;
    // Três metros de folga: a copa e a língua torta passam da célula.
    const a0 = Math.max(0, (x0 - 3) * POR_METRO), b0 = Math.max(0, (z0 - 3) * POR_METRO), a1 = Math.min(W, (x1 + 3) * POR_METRO), b1 = Math.min(this.altura, (z1 + 3) * POR_METRO);
    suja[0] = a0; suja[1] = b0; suja[2] = a1; suja[3] = b1;
    if (x1 <= x0) { suja.fill(0); return; }
    const macio = (v: Float32Array, x: number, z: number): number => {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, w = z - j;
      if (i < 0 || j < 0 || i >= L - 1 || j >= campo.altura - 1) return 0;
      const o = j * L + i;
      return (v[o] * (1 - u) + v[o + 1] * u) * (1 - w) + (v[o + L] * (1 - u) + v[o + L + 1] * u) * w;
    };
    for (let b = b0; b < b1; b++) for (let a = a0; a < a1; a++) {
      const p = (b * W + a) * 4, cx = (a + 0.5) / POR_METRO, cz = (b + 0.5) / POR_METRO, i = Math.floor(cx), j = Math.floor(cz), u = cx - i, w = cz - j;
      baixo[p] = (chao.canto(i, j) * (1 - u) + chao.canto(i + 1, j) * u) * (1 - w) + (chao.canto(i, j + 1) * (1 - u) + chao.canto(i + 1, j + 1) * u) * w - yBase;
      const q = macio(campo.macio, cx - 0.5, cz - 0.5), base = macio(campo.base, cx - 0.5, cz - 0.5), h = macio(campo.alta, cx - 0.5, cz - 0.5);
      const porte = porteDaChama(Math.max(h, 0.3));
      baixo[p + 1] = Math.max(0.35, porte * 1.9 * (0.3 + 0.7 * smoothstep(0.1, 0.75, q)));
      baixo[p + 2] = smoothstep(0.08, 0.5, base) * (0.45 + 0.55 * smoothstep(0.1, 0.7, q));
      baixo[p + 3] = base;
    }
    for (const c of corpos) {
      const x = (c.x - this.origem[0]) * POR_METRO - 0.5, z = (c.z - this.origem[1]) * POR_METRO - 0.5, R = (c.arvore ? 0.55 : c.raio + 0.25) * POR_METRO, y0 = c.y - yBase;
      if (c.baixo > 0.03) for (let b = Math.max(0, Math.ceil(z - R - 1)); b <= Math.min(this.altura - 1, z + R + 1); b++) for (let a = Math.max(0, Math.ceil(x - R - 1)); a <= Math.min(W - 1, x + R + 1); a++) {
        const d = Math.hypot(a - x, b - z) / R, k = 1 - smoothstep(0.35, 1.35, d), p = (b * W + a) * 4;
        if (k <= 0) continue;
        baixo[p] = baixo[p] || y0;
        baixo[p + 1] = Math.max(baixo[p + 1], c.sobe * (0.35 + 0.65 * k));
        baixo[p + 2] = Math.max(baixo[p + 2], c.baixo * k);
      }
      if (c.baixo > 0.03) this.caixa(c.x, c.z, R / POR_METRO + 0.9, c.y, c.y + c.sobe * 1.35);
      if (!c.arvore || c.copa < 0.03) continue;
      this.temCopa = true;
      const Rc = (c.raio + 0.35) * POR_METRO, meia = (c.alto * 0.52) / 2, meio = y0 + c.alto * 0.68;
      for (let b = Math.max(0, Math.ceil(z - Rc - 2)); b <= Math.min(this.altura - 1, z + Rc + 2); b++) for (let a = Math.max(0, Math.ceil(x - Rc - 2)); a <= Math.min(W - 1, x + Rc + 2); a++) {
        const d = Math.hypot(a - x, b - z) / Rc, k = c.copa * (1 - smoothstep(0.55, 1.25, d)), p = (b * W + a) * 4;
        if (k < copa[p + 2]) continue;
        copa[p] = meio;
        copa[p + 1] = meia * Math.sqrt(Math.max(0.12, 1 - 0.85 * Math.min(1, d * d)));
        copa[p + 2] = k;
        copa[p + 3] = clamp(0.16 * c.alto + 0.5, 0.8, 2);
      }
      this.caixa(c.x, c.z, Rc / POR_METRO + 0.9, c.y + c.alto * 0.3, c.y + c.alto + clamp(0.3 * c.alto + 1, 1.5, 3.5));
    }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const o = z * L + x;
      if (campo.macio[o] < 0.05 || !campo.pertoDaBase[o]) continue;
      const p = ((z * POR_METRO + 1) * W + x * POR_METRO + 1) * 4, y = yBase + baixo[p];
      this.caixa(this.origem[0] + x + 0.5, this.origem[1] + z + 0.5, 0.95, y - 0.25, y + Math.max(baixo[p + 1], baixo[p - 3]) * 1.35 + 0.2);
    }
    void caixas;
  }

  private caixa(x: number, z: number, meia: number, y0: number, y1: number): void {
    if (this.nCaixas >= MAX_CAIXAS) return;
    this.caixas.set([x, z, meia, y0, y1], this.nCaixas++ * CAMPOS_DA_CAIXA);
  }
}
