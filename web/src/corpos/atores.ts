/** QUEM DESENHA CADA ANIMAL: a peça de cada um de `dados/corpos.json`. Animal novo é uma linha aqui; quem tem a forma simples traz só a forma. */
import type * as THREE from 'three';
import DADOS from '../../../dados/corpos.json';
import type { Animal } from '../sim/animal';
import type { WolfActor } from '../world';
import type { Ator } from './ator';
import { AtorDeFio } from './ator_fio';
import { AtorDeForma } from './ator_forma';
import { AtorLobo } from './ator_lobo';
import { BISAO } from './bisao';
import { BOLA } from './bola';
import { COBRA } from './cobra';
import { GARCA } from './garca';

/** O que a cena já carregou: o lobo é um modelo servido. */
export interface Modelos { readonly wolf: WolfActor; readonly group: THREE.Object3D }

const ATORES: Readonly<Record<Animal, (modelos: Modelos) => Ator>> = {
  lobo: ({ wolf }) => new AtorLobo(wolf),
  bola: () => new AtorDeForma('bola', BOLA, DADOS.bola),
  cobra: () => new AtorDeFio('cobra', COBRA, DADOS.cobra),
  garca: () => new AtorDeForma('garca', GARCA, DADOS.garca),
  bisao: () => new AtorDeForma('bisao', BISAO, DADOS.bisao),
};

/** O desenho do animal, já na cena: o que nasce agora entra escondido. */
export function desenhar(animal: Animal, modelos: Modelos): Ator {
  const ator = ATORES[animal](modelos);
  if (!ator.root.parent) {
    ator.root.visible = false;
    modelos.group.add(ator.root);
  }
  return ator;
}
