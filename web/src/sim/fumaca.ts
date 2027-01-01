/**
 * A FUMAÇA DO FOGO — LÓGICA PURA (operador: avisa de longe, esconde quem está dentro, espanta os bichos, não fere; o vento a leva).
 * Uma grade mais grossa que a do fogo, presa ao mundo: cada chama a enche, o vento a carrega de célula em célula sem perder
 * nada no caminho, ela se espalha um pouco no ar parado e se desfaz com o tempo. O que sai da janela se perde. Quem desenha e
 * quem se esconde perguntam por `em`; o espanto sai de `sustos`. Números em `dados/fogo.json` (`fumaca`).
 */
import type { Fogo } from './fogo';
import { numerosDe } from './cfg';
import { clamp01 } from './rng';
import type { Vec2 } from './vec';

/** Reserva do JSON (mesmos valores). */
export const PADRAO_FUMACA = {
  /** `por_s`: densidade que a chama de calor 1 solta por segundo na célula dela; `some_s`: em quanto tempo cai a 1/e; `leva_ms`: m/s por unidade de vento; `espalha`: m²/s, no ar parado. */
  fumaca: { passo_s: 0.2, por_s: 0.2, some_s: 9, leva_ms: 4, espalha: 0.4, espanta: 0.25, susto_s: 3 },
};
/** Com esta fumaça em volta, quem está parado não é visto. */
export const FUMACA_ESCONDE = 0.5;
/** O lado da célula (m). */
export const LADO_FUMACA = 2;
/** O lado do pedaço que espanta de uma vez, em células. */
const PEDACO = 2;
/** Menos que isto é ar limpo. */
const NADA = 1e-3;

export class Fumaca {
  /** Colunas e linhas; a célula `(0, 0)` começa em `origem × LADO_FUMACA` m. */
  readonly colunas: number;
  readonly linhas: number;
  origem: readonly [number, number];
  /** Sem teto: quem pergunta por `em` recebe até 1. */
  densidade: Float32Array;
  private outra: Float32Array;
  private readonly cfg: Readonly<(typeof PADRAO_FUMACA)['fumaca']>;
  private resto = 0;
  private ha = false;
  private vez = 0;

  /** `largura` e `altura` da janela e a origem dela, em metros de mundo. */
  constructor(largura: number, altura: number, [x, z]: readonly [number, number], cfg: unknown = {}) {
    this.colunas = Math.ceil(largura / LADO_FUMACA) + 1;
    this.linhas = Math.ceil(altura / LADO_FUMACA) + 1;
    this.origem = [Math.floor(x / LADO_FUMACA), Math.floor(z / LADO_FUMACA)];
    this.cfg = numerosDe(cfg, PADRAO_FUMACA).fumaca;
    this.densidade = new Float32Array(this.colunas * this.linhas);
    this.outra = new Float32Array(this.densidade.length);
  }

  /** `vento(x, z)`: direção × força no ponto de mundo. */
  passo(dt: number, fogo: Fogo, vento: (x: number, z: number) => Vec2): void {
    const arde = fogo.temQuentes;
    if (!this.ha && !arde) return;
    const { passo_s } = this.cfg;
    // Depois de um quadro muito longo (a aba escondida) ela não corre atrás.
    this.resto = Math.min(this.resto + dt, 5 * passo_s);
    while (this.resto >= passo_s) {
      this.resto -= passo_s;
      if (arde) this.encher(passo_s, fogo);
      this.levar(passo_s, vento);
    }
  }

  private encher(dt: number, fogo: Fogo): void {
    const { por_s } = this.cfg, L = fogo.largura, [ox, oz] = fogo.origem, [cx, cz] = this.origem;
    for (const i of fogo.quentes()) {
      const calor = fogo.calor[i];
      if (calor <= 0) continue;
      const c = Math.floor((ox + (i % L)) / LADO_FUMACA) - cx, l = Math.floor((oz + Math.floor(i / L)) / LADO_FUMACA) - cz;
      this.densidade[l * this.colunas + c] += por_s * calor * dt;
    }
  }

  private levar(dt: number, vento: (x: number, z: number) => Vec2): void {
    const { some_s, leva_ms, espalha } = this.cfg, C = this.colunas, n = this.linhas, de = this.densidade, para = this.outra.fill(0);
    const fica = Math.exp(-dt / some_s), k = (leva_ms * dt) / LADO_FUMACA, e = Math.min(0.1, (espalha * dt) / LADO_FUMACA ** 2), [cx, cz] = this.origem;
    this.ha = false;
    for (let l = 0; l < n; l++) for (let c = 0; c < C; c++) {
      const d = de[l * C + c] * fica;
      if (d < NADA) continue;
      this.ha = true;
      const v = vento((cx + c + 0.5) * LADO_FUMACA, (cz + l + 0.5) * LADO_FUMACA);
      let fx = v.x * k, fz = v.y * k;
      // Num passo só, ela não atravessa mais que uma célula.
      const s = Math.abs(fx) + Math.abs(fz) + 4 * e;
      if (s > 1) {
        fx *= (1 - 4 * e) / (s - 4 * e);
        fz *= (1 - 4 * e) / (s - 4 * e);
      }
      para[l * C + c] += d * (1 - Math.abs(fx) - Math.abs(fz) - 4 * e);
      const dar = (cc: number, ll: number, parte: number): void => {
        if (parte > 0 && cc >= 0 && ll >= 0 && cc < C && ll < n) para[ll * C + cc] += d * parte;
      };
      dar(c + 1, l, e + Math.max(0, fx));
      dar(c - 1, l, e + Math.max(0, -fx));
      dar(c, l + 1, e + Math.max(0, fz));
      dar(c, l - 1, e + Math.max(0, -fz));
    }
    this.outra = de;
    this.densidade = para;
  }

  private celula(c: number, l: number): number {
    return c >= 0 && l >= 0 && c < this.colunas && l < this.linhas ? this.densidade[l * this.colunas + c] : 0;
  }

  /** Resta alguma na janela. */
  get tem(): boolean {
    return this.ha;
  }

  /** Quanta fumaça há no ponto de mundo (0: ar limpo; 1: não se vê nada dentro). */
  em(x: number, z: number): number {
    if (!this.ha) return 0;
    const px = x / LADO_FUMACA - 0.5 - this.origem[0], pz = z / LADO_FUMACA - 0.5 - this.origem[1], c = Math.floor(px), l = Math.floor(pz), tx = px - c, tz = pz - l;
    return clamp01((this.celula(c, l) * (1 - tx) + this.celula(c + 1, l) * tx) * (1 - tz) + (this.celula(c, l + 1) * (1 - tx) + this.celula(c + 1, l + 1) * tx) * tz);
  }

  /**
   * De onde ela espanta neste quadro: cada pedaço enfumaçado fala uma vez a cada `susto_s` s, em rodízio. O ponto fica do lado
   * mais denso, então quem foge dele sai para o ar limpo.
   */
  sustos(dt: number, espantar: (x: number, z: number) => void): void {
    if (!this.ha) return;
    const { espanta, susto_s } = this.cfg, C = Math.ceil(this.colunas / PEDACO), total = C * Math.ceil(this.linhas / PEDACO), lado = PEDACO * LADO_FUMACA;
    const antes = this.vez;
    // No quadro longo ela espanta menos: a fila de sustos do quadro é curta, e o do pulo também precisa caber.
    this.vez += (total * Math.min(dt, 0.05)) / susto_s;
    for (let k = Math.floor(antes); k < Math.floor(this.vez); k++) {
      const p = k % total, x = this.origem[0] * LADO_FUMACA + ((p % C) + 0.5) * lado, z = this.origem[1] * LADO_FUMACA + (Math.floor(p / C) + 0.5) * lado;
      if (this.em(x, z) < espanta) continue;
      const gx = this.em(x + lado / 2, z) - this.em(x - lado / 2, z), gz = this.em(x, z + lado / 2) - this.em(x, z - lado / 2), g = Math.hypot(gx, gz);
      espantar(g > NADA ? x + (gx / g) * (lado / 2) : x, g > NADA ? z + (gz / g) * (lado / 2) : z);
    }
    this.vez %= total;
  }

  /** A janela mudou: o que ela tinha na parte comum continua no mesmo lugar do mundo. */
  mudarPara([x, z]: readonly [number, number]): void {
    const nova: readonly [number, number] = [Math.floor(x / LADO_FUMACA), Math.floor(z / LADO_FUMACA)], dx = nova[0] - this.origem[0], dz = nova[1] - this.origem[1], C = this.colunas, para = this.outra.fill(0);
    for (let l = 0; l < this.linhas; l++) for (let c = 0; c < C; c++) para[l * C + c] = this.celula(c + dx, l + dz);
    this.outra = this.densidade;
    this.densidade = para;
    this.origem = nova;
  }
}
