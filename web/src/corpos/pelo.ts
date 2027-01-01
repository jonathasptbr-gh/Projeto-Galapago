/**
 * O PELO de um corpo: tufos finos deitados sobre a pele, muitos e juntos, que leem como pelagem macia. O animal diz onde
 * a pele dele está (`Couro`) e para onde cada tufo deita (`Fio`); a peça assenta. `U` é como ele nomeia um ponto da pele.
 */
import type { V3 } from '../sim/v3';
import { tufo, type Molde, type Preso, type Tom } from './molde';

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
}

/** O acaso repetível do tufo `i`, de 0 a 1. */
export const acaso = (i: number): number => (i * 0.754877) % 1;

/** Cobre o couro com os fios. A raiz entra `raiz` metros na pele: o tufo nasce de dentro, sem degrau. */
export function pelagem<U>(m: Molde, couro: Couro<U>, fios: Iterable<Fio<U>>, raiz = 0.008): void {
  for (const f of fios) {
    tufo(m, couro.pele(f.de, -raiz), couro.pele(f.ate, f.sai), f.larg, couro.fora(f.de), couro.meio(f.de), couro.preso(f.de), couro.preso(f.ate), f.tom, f.ponta);
  }
}
