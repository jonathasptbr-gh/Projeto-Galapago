/**
 * A CAMUFLAGEM (docs/guias/percepcao.md#camuflagem): quem a tem copia as cores do chão em volta, e quanto menos o chão em que está
 * foge delas, menos ele é percebido. A cor copiada desbota onde não serve. Aqui só há cores e tempo: quem lê o chão é
 * `sistemas/camuflagem`, e quem pinta o pelo, `corpos/corpo_animal`. Lógica pura.
 */
import type { Rgb } from './cor';
import { clamp01, smoothstep } from './rng';

/** O bloco `camuflagem` de um animal (`dados/corpos.json`). */
export interface DadosDaCamuflagem {
  /** A notoriedade dele com a cor inteira e igual à do chão. */
  readonly notoriedade: number;
  /** A que distância (m) ele copia e compara o chão. */
  readonly raio_m: number;
  /** A cor corre pelo pelo neste tempo, desbota neste onde não serve e, desfeita, some neste (s). */
  readonly corre_s: number;
  readonly desbota_s: number;
  readonly desfaz_s: number;
  /** Até esta diferença de cor (OKLab) ele ainda é igual ao chão; desta em diante, não engana ninguém. */
  readonly igual: readonly [number, number];
}

/** As cores copiadas (linear) e quanto do chão era de cada uma (somam 1). */
export interface Paleta {
  readonly cores: readonly Rgb[];
  readonly partes: readonly number[];
  /** Quais delas são de capim. */
  readonly capim: readonly boolean[];
}
export const CORES_DA_PALETA = 4;
/** Quanto a percepção demora a acompanhar o chão (s). */
const PERCEBE_S = 0.35;
/** Acima desta semelhança a cor não desbota. */
const SERVE = 0.6;

/** O OKLab de uma cor linear: nele a distância é a que o olho vê. */
function oklab([r, g, b]: Readonly<Rgb>): Rgb {
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.6300 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
/** O claro e o escuro pesam menos que o matiz: a sombra do corpo já os muda. */
const CLARO = 0.7;
const dista = (a: Readonly<Rgb>, b: Readonly<Rgb>): number => Math.hypot((a[0] - b[0]) * CLARO, a[1] - b[1], a[2] - b[2]);

/** As cores de `amostras` em poucas: as mais diferentes entre si, cada uma na média das que lhe são próximas. `deCapim`: as que são dele. */
export function paletaDe(amostras: readonly Rgb[], deCapim: readonly boolean[] = []): Paleta {
  const labs = amostras.map(oklab), n = amostras.length, centro: number[] = [0];
  while (centro.length < Math.min(CORES_DA_PALETA, n)) {
    let longe = -1, d = -1;
    labs.forEach((l, i) => { const k = Math.min(...centro.map((c) => dista(l, labs[c]))); if (k > d) { d = k; longe = i; } });
    centro.push(longe);
  }
  let meios = centro.map((i) => labs[i]), grupo: number[] = [];
  const somas = (de: readonly Rgb[]): Rgb[] => meios.map((m, c) => {
    const s: Rgb = [0, 0, 0];
    let k = 0;
    de.forEach((v, i) => { if (grupo[i] === c) { k++; for (let e = 0; e < 3; e++) s[e] += v[e]; } });
    return k ? [s[0] / k, s[1] / k, s[2] / k] : m;
  });
  for (let volta = 0; volta < 4; volta++) {
    grupo = labs.map((l) => meios.reduce((melhor, m, c) => (dista(l, m) < dista(l, meios[melhor]) ? c : melhor), 0));
    if (volta < 3) meios = somas(labs);
  }
  const partes = meios.map((_, c) => grupo.filter((g) => g === c).length / n), cores = somas(amostras);
  const capim = meios.map((_, c) => grupo.reduce((s, g, i) => s + (g === c ? (deCapim[i] ? 1 : -1) : 0), 0) > 0);
  const ficam = partes.map((p, c) => (p > 0 ? c : -1)).filter((c) => c >= 0);
  return { cores: ficam.map((c) => cores[c]), partes: ficam.map((c) => partes[c]), capim: ficam.map((c) => capim[c]) };
}

/** Quanto (m OKLab) as duas paletas diferem: cada cor de uma procura a mais parecida da outra, nos dois sentidos. */
export function diferenca(a: Paleta, b: Paleta): number {
  const la = a.cores.map(oklab), lb = b.cores.map(oklab);
  const de = (x: Rgb[], p: readonly number[], y: Rgb[]): number => x.reduce((s, c, i) => s + p[i] * Math.min(...y.map((d) => dista(c, d))), 0);
  return Math.max(de(la, a.partes, lb), de(lb, b.partes, la));
}

/** O que o pelo mostra. O objeto é reescrito a cada passo. */
export interface PeloTingido {
  /** A cor de antes e a de agora, e quanto (0 a 1) cada uma cobre o pelo. */
  de: Paleta | null;
  deQuanto: number;
  para: Paleta | null;
  quanto: number;
  /** Até onde a nova já correu (0 a 1). */
  onda: number;
}

export class Camuflagem {
  readonly pelo: PeloTingido = { de: null, deQuanto: 0, para: null, quanto: 0, onda: 1 };
  /** Quanto ele engana agora (0 a 1). */
  forca = 0;
  private desfazendo = false;
  /** Quanto a cor de agora, e a de antes, combinam com o chão. */
  private igual = 0;
  private igualDe = 0;

  /** Há cor no pelo? */
  get tingido(): boolean { return this.pelo.quanto > 0 || (this.pelo.onda < 1 && this.pelo.deQuanto > 0); }
  /** Copia o chão. A cor que houver sai por baixo da nova. */
  copiar(chao: Paleta): void {
    const { pelo } = this;
    if (pelo.onda >= 0.5) {
      pelo.de = pelo.para;
      pelo.deQuanto = pelo.quanto;
      this.igualDe = this.igual;
    }
    pelo.para = chao;
    pelo.quanto = 1;
    pelo.onda = 0;
    this.desfazendo = false;
    this.igual = 1;
  }
  /** A cor cai do pelo, depressa. */
  desfazer(): void { this.desfazendo = true; }
  /** Ele é outro: nada do que copiou fica. */
  zerar(): void {
    Object.assign(this.pelo, { de: null, deQuanto: 0, para: null, quanto: 0, onda: 1 });
    this.forca = this.igual = 0;
    this.desfazendo = false;
  }
  /** O chão de agora, lido de tempo em tempo. */
  comparar(chao: Paleta, d: DadosDaCamuflagem): void {
    if (this.pelo.para) this.igual = 1 - smoothstep(d.igual[0], d.igual[1], diferenca(this.pelo.para, chao));
  }
  passo(dt: number, d: DadosDaCamuflagem): void {
    const { pelo } = this;
    if (pelo.onda < 1) pelo.onda = Math.min(1, pelo.onda + dt / d.corre_s);
    const some = this.desfazendo ? dt / d.desfaz_s : (dt / d.desbota_s) * clamp01(1 - this.igual / SERVE);
    pelo.quanto = Math.max(0, pelo.quanto - some);
    pelo.deQuanto = pelo.onda >= 1 ? 0 : Math.max(0, pelo.deQuanto - some);
    if (!pelo.quanto) this.desfazendo = false;
    const alvo = pelo.quanto * pelo.onda * this.igual + pelo.deQuanto * (1 - pelo.onda) * this.igualDe;
    this.forca = alvo + (this.forca - alvo) * Math.exp(-dt / PERCEBE_S);
    if (this.forca < 1e-3 && !alvo) this.forca = 0;
  }
  /** A notoriedade de quem, sem camuflagem, tem `propria`. */
  notoriedade(propria: number, d: DadosDaCamuflagem): number { return propria + (d.notoriedade - propria) * this.forca; }
}
