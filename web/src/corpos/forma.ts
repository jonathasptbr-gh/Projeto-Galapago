/** O que um animal de formas simples traz para virar corpo: as juntas, o molde e as poses. Um arquivo por animal, e o índice em `atores.ts`. */
import type { V3 } from '../sim/v3';
import type { Molde } from './molde';
import type { Marcha, NomePose, Pose } from './pose';

export interface Osso {
  readonly pai: string | null;
  /** Onde ela fica no molde, em descanso (m). */
  readonly em: V3;
}

/** O que a pose sabe do momento: a marcha (só as de andar) e a altura do que ele come (m do molde, do chão). */
export interface Momento { readonly marcha?: Marcha; readonly alvo?: number }

export interface Forma {
  /** O pai vem sempre antes do filho. */
  readonly juntas: Readonly<Record<string, Osso>>;
  molde(m: Molde): void;
  /** `f` é a fase (0 a 1). */
  pose(nome: NomePose, f: number, momento: Momento): Pose;
  /** Na fase `f` da marcha `nome`, ele está no chão? Ao voltar a ele, marca a lama e soa. */
  noChao(nome: 'andar' | 'correr', f: number, marcha: Marcha): boolean;
}
