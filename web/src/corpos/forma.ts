/** O que um animal traz para virar corpo: as juntas, o molde e as poses. Um arquivo por animal, e o índice em `corpo_animal.ts`. */
import type { V3 } from '../sim/v3';
import type { Molde } from './molde';
import type { Marcha, NomePose, Pose } from './pose';

export interface Osso {
  readonly pai: string | null;
  /** Onde ela fica no molde, em descanso (m). */
  readonly em: V3;
}

/** Uma perna de dois ossos: o pé vai aonde a pose manda, e a coxa e a canela dobram até ele. */
export interface Perna {
  readonly coxa: string;
  readonly canela: string;
  readonly pe: string;
  /** Para onde o joelho aponta: 1 à frente, −1 para trás. */
  readonly joelho: 1 | -1;
}

export interface Forma {
  /** O pai vem sempre antes do filho. */
  readonly juntas: Readonly<Record<string, Osso>>;
  readonly pernas?: Readonly<Record<string, Perna>>;
  molde(m: Molde): void;
  /** `f` é a fase (0 a 1). A marcha vem dos dados: só as poses de andar a têm. */
  pose(nome: NomePose, f: number, marcha: Marcha | null): Pose;
}
