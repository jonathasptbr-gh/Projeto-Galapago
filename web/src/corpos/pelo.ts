/**
 * O PELO de um corpo: tufos finos deitados sobre a pele, muitos e juntos, que leem como pelagem macia. O animal diz onde
 * a pele dele está (`Couro`) e para onde cada tufo deita (`Fio`); a peça assenta. `U` é como ele nomeia um ponto da pele.
 */
import { cruz, ponto, soma, sub, unit, type V3 } from '../sim/v3';
import { TAU } from '../sim/vec';
import { noAnel, tufo, type Anel, type Molde, type Preso, type Tom } from './molde';

export interface Couro<U> {
  /** O ponto da pele, `sai` metros para fora dela. */
  pele(u: U, sai: number): V3;
  /** Para onde a pele olha ali. */
  fora(u: U): V3;
  /** O meio do corpo por trás desse ponto. */
  meio(u: U): V3;
  preso(u: U): Preso;
}

/** Um tufo: a raiz, a ponta, a largura e quanto a ponta sai da pele (m). */
export interface Fio<U> {
  readonly de: U;
  readonly ate: U;
  readonly larg: number;
  readonly sai: number;
  readonly tom: Tom;
  readonly ponta: Tom;
  /** O pelo que pende: quanto a ponta cai além da pele (m). */
  readonly pende?: V3;
}

/** O acaso repetível do tufo `i`, de 0 a 1. */
export const acaso = (i: number): number => (i * 0.754877) % 1;

/** Cobre o couro com os fios. A raiz entra `raiz` metros na pele: o tufo nasce de dentro, sem degrau. */
export function pelagem<U>(m: Molde, couro: Couro<U>, fios: Iterable<Fio<U>>, raiz = 0.008): void {
  for (const f of fios) {
    const ate = couro.pele(f.ate, f.sai);
    tufo(m, couro.pele(f.de, -raiz), f.pende ? soma(ate, f.pende) : ate, f.larg, couro.fora(f.de), couro.meio(f.de), couro.preso(f.de), couro.preso(f.ate), f.tom, f.ponta);
  }
}

/** Um ponto da casca de anéis: `k` é o anel (com fração) e `a` o ângulo em volta dele: 0 em cima, π embaixo, positivo à esquerda. */
export interface NaCasca { readonly k: number; readonly a: number }

/** A pele de uma `casca` já feita com os mesmos anéis. */
export function couroDosAneis(aneis: readonly Anel[]): Couro<NaCasca> {
  const preso = ({ k }: NaCasca): Preso => {
    const { a, b, t } = noAnel(aneis, k);
    // A casca só passa de uma junta a outra vizinha: entre dois anéis são no máximo duas.
    const pesos = new Map<string, number>();
    for (const [j, w] of [[a.j, 1 - t], [b.j, t]] as const) for (const [n, p] of typeof j === 'string' ? [[j, 1] as const] : [[j[0], 1 - j[2]] as const, [j[1], j[2]] as const]) if (w * p > 0) pesos.set(n, (pesos.get(n) ?? 0) + w * p);
    const [x, y] = [...pesos].sort((p, q) => q[1] - p[1]);
    return y ? [x[0], y[0], y[1] / (x[1] + y[1])] : x[0];
  };
  const pele = ({ k, a }: NaCasca, sai: number): V3 => {
    const { c, larg, cima, w, h } = noAnel(aneis, k, Math.cos(a)), l = Math.sin(a) * (w + sai), y = Math.cos(a) * (h + sai);
    return [c[0] + larg[0] * l + cima[0] * y, c[1] + larg[1] * l + cima[1] * y, c[2] + larg[2] * l + cima[2] * y];
  };
  const meio = ({ k }: NaCasca): V3 => noAnel(aneis, k).c;
  return {
    pele, meio, preso,
    fora(u) {
      const e = 0.04, k0 = Math.max(0, u.k - 0.3), k1 = Math.min(aneis.length - 1, u.k + 0.3);
      const n = unit(cruz(sub(pele({ k: u.k, a: u.a + e }, 0), pele({ k: u.k, a: u.a - e }, 0)), sub(pele({ k: k1, a: u.a }, 0), pele({ k: k0, a: u.a }, 0))));
      return ponto(n, sub(pele(u, 0), meio(u))) < 0 ? [-n[0], -n[1], -n[2]] : n;
    },
  };
}

/** Como o pelo de um trecho da casca se deita. */
export interface Trecho {
  /** De que anel a que anel, e a distância entre fileiras e entre tufos (m). */
  readonly de: number;
  readonly ate: number;
  readonly passo: number;
  /** A meia-volta coberta, a partir de cima (rad): π cobre o corpo todo. */
  readonly volta?: readonly [number, number];
  /** O comprimento, a largura e quanto a ponta sai (m), por ponto; `null` onde não nasce pelo. */
  readonly fio: (u: NaCasca) => null | { longo: number; larg: number; sai: number; tom: Tom; ponta: Tom; pende?: V3; /** Quanto do comprimento vai ao longo da casca (negativo recua nos anéis); o resto escorre para baixo. */ corre: number };
}

/** Os tufos de um trecho da casca: fileiras desencontradas, na mesma densidade onde ela é larga e onde é fina. */
export function* fiosDoTrecho(aneis: readonly Anel[], { de, ate, passo, volta = [0, Math.PI], fio }: Trecho): Generator<Fio<NaCasca>> {
  let n = 0;
  for (let k = de, fileira = 0; k <= ate; fileira++) {
    const { w, h, longe } = noAnel(aneis, k), h2 = noAnel(aneis, k, -1).h, r = (2 * w + h + h2) / 4;
    const cabem = Math.max(2, Math.round((r * (volta[1] - volta[0])) / passo));
    for (const lado of [1, -1]) for (let i = 0; i < cabem; i++) {
      const s = acaso(++n), a = volta[0] + ((i + (fileira % 2 ? 0.25 : 0.75) + 0.4 * (s - 0.5)) / cabem) * (volta[1] - volta[0]);
      const u: NaCasca = { k: Math.min(aneis.length - 1, Math.max(0, k + (0.5 * (acaso(n * 7) - 0.5) * passo) / longe)), a: lado * a }, este = fio(u);
      if (!este) continue;
      const { corre, longo, ...f } = este, l = longo * (0.8 + 0.4 * s);
      const desce = Math.sqrt(Math.max(0, 1 - corre * corre));
      yield { ...f, de: u, ate: { k: Math.min(aneis.length - 1, Math.max(0, u.k + (corre * l) / longe)), a: lado * Math.min(Math.PI, a + (desce * l * Math.sin(Math.min(a, Math.PI / 2) + 0.15)) / r) } };
    }
    k += passo / longe;
  }
}

/** O ângulo em volta da casca, sem o lado: 0 em cima, 1 embaixo. */
export const deCima = ({ a }: NaCasca): number => Math.abs(a) / (TAU / 2);
