/**
 * ENSAIO: O MAPA DO FOGO COM VOLUME. Duas folhas vistas de cima, de meio metro por ponto, dizem onde há fogo em cada coluna do ar: a de
 * baixo (capim, arbusto e tronco: o chão, até onde a chama sobe, o calor) e a da copa (o meio, a meia altura, o calor). O raio da
 * câmera (`chama_volume`) as lê a cada passo. Só lê o fogo.
 */
import { type CampoDaChama, type ChaoDaChama } from './chama';
import { porteDaChama } from './chama_altura';
import type { CorpoEmChamas } from './chama_planta';
import { type ArvoreDesenhada, FolhagemEmChamas } from './chama_folhagem';
import { ruidoValor } from './mapa/ruido';
import { smoothstep } from './rng';

/** Pontos do mapa por metro. */
export const POR_METRO = 2;
/** Uma coluna com fogo: centro (x, z), meia largura, de onde a onde ela vai (y). */
export const CAMPOS_DA_CAIXA = 5;
const MAX_CAIXAS = 900;
/** O quanto a beira do fogo se entorta (m, de ponta a ponta). */
const ENTORTA = 1.5;

export class MapaDoVolume {
  readonly largura: number;
  readonly altura: number;
  /** chão, altura da chama, calor, base. */
  readonly baixo: Float32Array;
  /** Nas árvores: até onde o fogo subiu no tronco (m), calor da casca, calor da folha. */
  readonly copa: Float32Array;
  readonly caixas = new Float32Array(MAX_CAIXAS * CAMPOS_DA_CAIXA);
  readonly folhagem: FolhagemEmChamas;
  nCaixas = 0;
  temCopa = false;
  /** Muda a cada passo: o desenho sobe de novo. */
  vez = 0;
  /** Quanto cada ponto lê o fogo ao lado (m): sem isto a beira sairia nos quadrados das células. */
  private readonly torta: Float32Array;
  private suja: [number, number, number, number] = [0, 0, 0, 0];

  /** As alturas se guardam a partir de `yBase`: números pequenos cabem em 16 bits. */
  constructor(readonly celulas: number, readonly fileiras: number, readonly origem: readonly [number, number], readonly yBase: number) {
    this.largura = celulas * POR_METRO;
    this.altura = fileiras * POR_METRO;
    this.baixo = new Float32Array(this.largura * this.altura * 4);
    this.copa = new Float32Array(this.largura * this.altura * 4);
    this.torta = new Float32Array(this.largura * this.altura * 2);
    for (let b = 0; b < this.altura; b++) for (let a = 0; a < this.largura; a++) for (let k = 0; k < 2; k++) {
      const x = origem[0] + a / POR_METRO, z = origem[1] + b / POR_METRO;
      this.torta[(b * this.largura + a) * 2 + k] = ENTORTA * (ruidoValor(x / 1.7, z / 1.7, 61 + k) + 0.5 * ruidoValor(x / 0.8, z / 0.8, 67 + k) - 0.75);
    }
    this.folhagem = new FolhagemEmChamas(celulas, fileiras, origem);
  }

  encher(campo: CampoDaChama, chao: ChaoDaChama, corpos: readonly CorpoEmChamas[], desenhada: (x: number, z: number) => ArvoreDesenhada | null = () => null): void {
    const alturaEm = (cx: number, cz: number): number => {
      const i = Math.floor(cx), j = Math.floor(cz), u = cx - i, w = cz - j;
      return (chao.canto(i, j) * (1 - u) + chao.canto(i + 1, j) * u) * (1 - w) + (chao.canto(i, j + 1) * (1 - u) + chao.canto(i + 1, j + 1) * u) * w;
    };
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
      const p = (b * W + a) * 4, cx = (a + 0.5) / POR_METRO, cz = (b + 0.5) / POR_METRO;
      baixo[p] = alturaEm(cx, cz) - yBase;
      const tx = cx - 0.5 + this.torta[(b * W + a) * 2], tz = cz - 0.5 + this.torta[(b * W + a) * 2 + 1], q = macio(campo.macio, tx, tz), base = macio(campo.base, tx, tz), h = macio(campo.alta, tx, tz);
      const porte = porteDaChama(Math.max(h, 0.3));
      baixo[p + 1] = Math.max(0.35, porte * 1.8 * (0.3 + 0.7 * smoothstep(0.1, 0.75, q)));
      baixo[p + 2] = smoothstep(0.08, 0.5, base) * (0.45 + 0.55 * smoothstep(0.1, 0.7, q));
      baixo[p + 3] = base;
    }
    for (const c of corpos) {
      const x = (c.x - this.origem[0]) * POR_METRO - 0.5, z = (c.z - this.origem[1]) * POR_METRO - 0.5, R = (c.arvore ? 0.55 : c.raio + 0.25) * POR_METRO, y0 = c.y - yBase;
      if (c.baixo > 0.03 && !c.arvore) for (let b = Math.max(0, Math.ceil(z - R - 1)); b <= Math.min(this.altura - 1, z + R + 1); b++) for (let a = Math.max(0, Math.ceil(x - R - 1)); a <= Math.min(W - 1, x + R + 1); a++) {
        const d = Math.hypot(a - x, b - z) / R, k = 1 - smoothstep(0.35, 1.35, d), p = (b * W + a) * 4;
        if (k <= 0) continue;
        baixo[p] = baixo[p] || y0;
        baixo[p + 1] = Math.max(baixo[p + 1], c.sobe * (0.35 + 0.65 * k));
        baixo[p + 2] = Math.max(baixo[p + 2], c.baixo * k);
      }
      if (c.baixo > 0.03 && !c.arvore) this.caixa(c.x, c.z, R / POR_METRO + 1.25, c.y, c.y + c.sobe * 2.3);
      if (!c.arvore || c.baixo + c.copa < 0.03) continue;
      this.temCopa = true;
      const posta = this.folhagem.por(c.x, c.z, (wx, wz) => alturaEm(wx - this.origem[0], wz - this.origem[1]), () => desenhada(c.x, c.z));
      if (!posta) continue;
      // Quanto arde na folha e na casca; por onde a chama subiu no tronco. A forma é a da folhagem (`sim/chama_folhagem`).
      const [raio, de, ate] = posta, Rc = (raio + 0.9) * POR_METRO;
      for (let b = Math.max(0, Math.ceil(z - Rc)); b <= Math.min(this.altura - 1, z + Rc); b++) for (let a = Math.max(0, Math.ceil(x - Rc)); a <= Math.min(W - 1, x + Rc); a++) {
        const k = 1 - smoothstep(0.75, 1, Math.hypot(a - x, b - z) / Rc), p = (b * W + a) * 4;
        copa[p] = Math.max(copa[p], c.sobe);
        copa[p + 1] = Math.max(copa[p + 1], c.baixo * k);
        copa[p + 2] = Math.max(copa[p + 2], c.copa * k);
      }
      this.caixa(c.x, c.z, raio + 0.9, c.copa > 0.03 ? Math.max(c.y, de - 0.3) : c.y, c.copa > 0.03 ? ate + 2.1 : c.y + c.sobe + 1.2);
    }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const o = z * L + x;
      if (campo.macio[o] < 0.05 || !campo.pertoDaBase[o]) continue;
      const p = ((z * POR_METRO + 1) * W + x * POR_METRO + 1) * 4, y = yBase + baixo[p];
      this.caixa(this.origem[0] + x + 0.5, this.origem[1] + z + 0.5, 1.4, y - 0.25, y + Math.max(baixo[p + 1], baixo[p - 3]) * 2.3 + 0.2);
    }
    void caixas;
  }

  private caixa(x: number, z: number, meia: number, y0: number, y1: number): void {
    if (this.nCaixas >= MAX_CAIXAS) return;
    this.caixas.set([x, z, meia, y0, y1], this.nCaixas++ * CAMPOS_DA_CAIXA);
  }
}
