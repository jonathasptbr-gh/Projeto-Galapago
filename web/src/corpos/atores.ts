/** QUEM DESENHA CADA ANIMAL: a peça de cada um de `dados/corpos.json`. Animal novo é uma linha aqui. */
import type { Animal } from '../sim/animal';
import type { WolfActor } from '../world';
import type { Ator } from './ator';
import { AtorLobo } from './ator_lobo';

/** O que a cena já carregou: o lobo é um modelo servido. */
export interface Modelos { readonly wolf: WolfActor }

export const ATORES: Readonly<Record<Animal, (modelos: Modelos) => Ator>> = {
  lobo: ({ wolf }) => new AtorLobo(wolf),
};
