/**
 * O MAPA DO FOGO COM VOLUME (VF1). Duas folhas vistas de cima, de meio metro por ponto, dizem onde há fogo em cada coluna do ar: a de baixo
 * (capim e arbusto: o chão, até onde a língua mais alta sobe, o calor) e a das árvores (até onde o fogo subiu na casca, o calor dela e o da
 * folha; a forma é a de `sim/chama_folhagem`). O raio da câmera (`chama_volume`) as lê a cada passo, só dentro das caixas. Só lê o fogo.
 */
import type { CampoDaChama, ChaoDaChama } from './chama';
import { passaDaChama } from './chama_altura';
import chamaJson from '../../../dados/chama.json';
import type { CorpoEmChamas } from './chama_planta';
import { type ArvoreDesenhada, FolhagemEmChamas } from './chama_folhagem';
import { ruidoValor } from './mapa/ruido';
import { smoothstep } from './rng';

/** Pontos do mapa por metro. */
export const POR_METRO = 2;
/** Uma caixa com fogo: centro (x, z), meia largura, de onde a onde ela vai (y). */
export const CAMPOS_DA_CAIXA = 5;
export const MAX_CAIXAS = 1000;
/** Caixas que o chão pode tomar: passou disto, cada uma junta 2 × 2 células, ou 4 × 4. */
const CAIXAS_DO_CHAO = 420;
/** O quanto a beira do fogo se entorta (m, de ponta a ponta). */
const ENTORTA = 1.5;
/** Folga da língua torta e da que o vento deita, para cima e para o lado (m). */
const FOLGA = 0.9;

export class MapaDoVolume {
  readonly largura: number;
  readonly altura: number;
  /** chão (a partir de `yBase`), o alto da língua mais alta (m), calor, quanto é de um arbusto. */
  readonly baixo: Float32Array;
  /** Nas árvores: até onde o fogo subiu no tronco (m), calor da casca, calor da folha. */
  readonly copa: Float32Array;
  readonly caixas = new Float32Array(MAX_CAIXAS * CAMPOS_DA_CAIXA);
  readonly folhagem: FolhagemEmChamas;
  nCaixas = 0;
  temCopa = false;
  /** Muda a cada passo: o desenho sobe de novo o que está em `mudou`. */
  vez = 0;
  /** O pedaço das folhas que mudou no último passo, em pontos: [x0, z0, x1, z1). */
  readonly mudou: [number, number, number, number] = [0, 0, 0, 0];
  /** Quanto cada ponto lê o fogo ao lado (m): sem isto a beira sairia nos quadrados das células. Conta-se no primeiro fogo dali. */
  private readonly torta: Float32Array;
  private readonly cheia: [number, number, number, number] = [0, 0, 0, 0];

  /** As alturas se guardam a partir de `yBase`: números pequenos cabem em 16 bits. */
  constructor(readonly celulas: number, readonly fileiras: number, public origem: readonly [number, number], public yBase: number) {
    this.largura = celulas * POR_METRO;
    this.altura = fileiras * POR_METRO;
    const n = this.largura * this.altura;
    this.baixo = new Float32Array(n * 4);
    this.copa = new Float32Array(n * 4);
    this.torta = new Float32Array(n * 2).fill(NaN);
    this.folhagem = new FolhagemEmChamas(celulas, fileiras, origem);
  }

  /** A janela andou. */
  mudar(origem: readonly [number, number], yBase: number): void {
    if (origem[0] === this.origem[0] && origem[1] === this.origem[1]) return;
    this.origem = origem;
    this.yBase = yBase;
    this.torta.fill(NaN);
    this.folhagem.mudar(origem);
  }

  /** Cratera ou aterro: a árvore cujo chão mudou entra de novo. */
  relevo(chao: ChaoDaChama): void { this.folhagem.relevo((x, z) => chao.em(x - this.origem[0], z - this.origem[1])); }

  private entorta(a: number, b: number, k: 0 | 1): number {
    const o = (b * this.largura + a) * 2 + k, v = this.torta[o];
    if (v === v) return v;
    const x = this.origem[0] + a / POR_METRO, z = this.origem[1] + b / POR_METRO;
    return (this.torta[o] = ENTORTA * (ruidoValor(x / 1.7, z / 1.7, 61 + k) + 0.5 * ruidoValor(x / 0.8, z / 0.8, 67 + k) - 0.75));
  }

  encher(campo: CampoDaChama, chao: ChaoDaChama, corpos: readonly CorpoEmChamas[], desenhada: (x: number, z: number) => ArvoreDesenhada | null = () => null): void {
    const { largura: W, baixo, copa, cheia, mudou } = this, [x0, z0, x1, z1] = campo.caixa;
    for (let z = cheia[1]; z < cheia[3]; z++) for (const v of [baixo, copa]) v.fill(0, (z * W + cheia[0]) * 4, (z * W + cheia[2]) * 4);
    this.nCaixas = 0;
    this.temCopa = false;
    this.vez++;
    for (let k = 0; k < 4; k++) mudou[k] = cheia[k];
    cheia.fill(0);
    if (x1 <= x0) return;
    // Três metros de folga: a copa e a língua torta passam da célula.
    cheia[0] = Math.max(0, (x0 - 3) * POR_METRO); cheia[1] = Math.max(0, (z0 - 3) * POR_METRO);
    cheia[2] = Math.min(W, (x1 + 3) * POR_METRO); cheia[3] = Math.min(this.altura, (z1 + 3) * POR_METRO);
    if (mudou[2] <= mudou[0]) for (let k = 0; k < 4; k++) mudou[k] = cheia[k];
    for (let k = 0; k < 2; k++) { mudou[k] = Math.min(mudou[k], cheia[k]); mudou[k + 2] = Math.max(mudou[k + 2], cheia[k + 2]); }
    this.doChao(campo, chao);
    this.folhagem.volta();
    for (const c of corpos) {
      if (c.baixo + c.copa < 0.03) continue;
      if (c.arvore) this.daArvore(c, chao, desenhada);
      else this.doArbusto(c);
    }
    this.caixasDoChao(campo);
  }

  /** O capim e o mato miúdo: o calor das células, macio e torto. */
  private doChao(campo: CampoDaChama, chao: ChaoDaChama): void {
    const { largura: W, baixo, yBase, cheia: [a0, b0, a1, b1] } = this, L = campo.largura;
    const macio = (v: Float32Array, x: number, z: number): number => {
      const i = Math.floor(x), j = Math.floor(z), u = x - i, w = z - j;
      if (i < 0 || j < 0 || i >= L - 1 || j >= campo.altura - 1) return 0;
      const o = j * L + i;
      return (v[o] * (1 - u) + v[o + 1] * u) * (1 - w) + (v[o + L] * (1 - u) + v[o + L + 1] * u) * w;
    };
    for (let b = b0; b < b1; b++) for (let a = a0; a < a1; a++) {
      const p = (b * W + a) * 4, cx = (a + 0.5) / POR_METRO, cz = (b + 0.5) / POR_METRO;
      baixo[p] = chao.em(cx, cz) - yBase;
      // Longe de qualquer calor não há o que entortar.
      if (!this.perto(campo, cx, cz)) continue;
      const tx = cx - 0.5 + this.entorta(a, b, 0), tz = cz - 0.5 + this.entorta(a, b, 1), q = macio(campo.macio, tx, tz), h = Math.max(macio(campo.alta, tx, tz), 0.2);
      baixo[p + 1] = (h + passaDaChama('grama', h)) * (0.4 + 0.6 * smoothstep(0.1, 0.75, q));
      baixo[p + 2] = smoothstep(0.08, 0.5, macio(campo.base, tx, tz)) * (0.45 + 0.55 * smoothstep(0.1, 0.7, q));
    }
  }

  private perto({ macio, largura: L, altura: A }: CampoDaChama, x: number, z: number): boolean {
    const i = Math.floor(x), j = Math.floor(z);
    for (let b = Math.max(0, j - 2); b <= Math.min(A - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(L - 1, i + 2); a++) if (macio[b * L + a] > 0) return true;
    return false;
  }

  /** Os pontos do mapa a até `raio` m de (x, z), com a distância de cada um em partes dele. */
  private emVolta(x: number, z: number, raio: number, faz: (p: number, d: number) => void): void {
    const W = this.largura, a0 = (x - this.origem[0]) * POR_METRO - 0.5, b0 = (z - this.origem[1]) * POR_METRO - 0.5, r = raio * POR_METRO;
    for (let b = Math.max(0, Math.ceil(b0 - r)); b <= Math.min(this.altura - 1, b0 + r); b++) for (let a = Math.max(0, Math.ceil(a0 - r)); a <= Math.min(W - 1, a0 + r); a++) {
      const d = Math.hypot(a - a0, b - b0) / r;
      if (d < 1) faz((b * W + a) * 4, d);
    }
  }

  private doArbusto(c: CorpoEmChamas): void {
    const { baixo, yBase } = this, raio = Math.max(c.raio, 0.45) + 0.45;
    this.emVolta(c.x, c.z, raio, (p, d) => {
      const k = 1 - smoothstep(0.15, 1, d);
      baixo[p] ||= c.y - yBase;
      baixo[p + 1] = Math.max(baixo[p + 1], c.sobe * (0.15 + 0.85 * k * k));
      baixo[p + 2] = Math.max(baixo[p + 2], c.baixo * k);
      baixo[p + 3] = Math.max(baixo[p + 3], k);
    });
    this.caixa(c.x, c.z, raio + 0.3, c.y - 0.2, c.y + c.sobe + 0.2);
  }

  /** Quanto arde na folha e na casca, e por onde a chama subiu no tronco. */
  private daArvore(c: CorpoEmChamas, chao: ChaoDaChama, desenhada: (x: number, z: number) => ArvoreDesenhada | null): void {
    const posta = this.folhagem.por(c.x, c.z, (x, z) => chao.em(x - this.origem[0], z - this.origem[1]), () => desenhada(c.x, c.z));
    if (!posta) return;
    const { copa } = this, { raio, ate } = posta;
    this.temCopa = true;
    this.alargar(c.x - this.origem[0], c.z - this.origem[1], raio + FOLGA, chao);
    this.emVolta(c.x, c.z, raio + FOLGA, (p, d) => {
      const k = 1 - smoothstep(0.75, 1, d);
      copa[p] = Math.max(copa[p], c.sobe);
      copa[p + 1] = Math.max(copa[p + 1], c.baixo * k);
      copa[p + 2] = Math.max(copa[p + 2], c.copa * k);
    });
    const { folha, madeira } = chamaJson.passa_m, noAlto = Math.min(ate, c.y + c.sobe) + madeira;
    this.caixa(c.x, c.z, raio + 0.5, c.y - 0.1, Math.max(noAlto, c.copa > 0.03 ? ate + folha : 0));
  }

  /** A copa larga passa da folga da célula: o pedaço que sobe à placa e se limpa vai até ela, com o chão dela. */
  private alargar(x: number, z: number, raio: number, chao: ChaoDaChama): void {
    const { largura: W, baixo, yBase, cheia, mudou } = this, [a0, b0, a1, b1] = cheia;
    cheia[0] = Math.min(a0, Math.max(0, Math.floor((x - raio) * POR_METRO))); cheia[1] = Math.min(b0, Math.max(0, Math.floor((z - raio) * POR_METRO)));
    cheia[2] = Math.max(a1, Math.min(W, Math.ceil((x + raio) * POR_METRO))); cheia[3] = Math.max(b1, Math.min(this.altura, Math.ceil((z + raio) * POR_METRO)));
    for (let k = 0; k < 2; k++) { mudou[k] = Math.min(mudou[k], cheia[k]); mudou[k + 2] = Math.max(mudou[k + 2], cheia[k + 2]); }
    for (let b = cheia[1]; b < cheia[3]; b++) for (let a = cheia[0]; a < cheia[2]; a++) if (a < a0 || b < b0 || a >= a1 || b >= b1) baixo[(b * W + a) * 4] = chao.em((a + 0.5) / POR_METRO, (b + 0.5) / POR_METRO) - yBase;
  }

  /** As caixas do chão que arde: uma por célula ou, no incêndio grande, por quadrado delas. */
  private caixasDoChao({ macio, pertoDaBase, largura: L, caixa: [x0, z0, x1, z1] }: CampoDaChama): void {
    const { largura: W, baixo, yBase, origem: [ox, oz] } = this, arde = (o: number): boolean => macio[o] >= 0.05 && pertoDaBase[o] > 0;
    let n = 0;
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) n += Number(arde(z * L + x));
    const lado = n <= CAIXAS_DO_CHAO ? 1 : n <= 3 * CAIXAS_DO_CHAO ? 2 : 4;
    for (let z = z0; z < z1; z += lado) for (let x = x0; x < x1; x += lado) {
      let y0 = Infinity, y1 = -Infinity;
      for (let b = z; b < Math.min(z1, z + lado); b++) for (let a = x; a < Math.min(x1, x + lado); a++) if (arde(b * L + a)) {
        for (const p of [((b * POR_METRO) * W + a * POR_METRO) * 4, ((b * POR_METRO + 1) * W + a * POR_METRO + 1) * 4]) { y0 = Math.min(y0, baixo[p]); y1 = Math.max(y1, baixo[p] + baixo[p + 1]); }
      }
      if (y1 > y0) this.caixa(ox + x + lado / 2, oz + z + lado / 2, lado / 2 + FOLGA, yBase + y0 - 0.25, yBase + y1 + 0.3);
    }
  }

  private caixa(x: number, z: number, meia: number, y0: number, y1: number): void {
    if (this.nCaixas >= MAX_CAIXAS) return;
    const p = this.nCaixas++ * CAMPOS_DA_CAIXA, c = this.caixas;
    c[p] = x; c[p + 1] = z; c[p + 2] = meia; c[p + 3] = y0; c[p + 4] = y1;
  }
}
