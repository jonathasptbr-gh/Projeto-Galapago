/** O DESENHO de um animal, como os sistemas o veem: um por corpo, feito das peças dele (`atores.ts`). Quem o lê não sabe de que animal é. */
import type * as THREE from 'three';
import type { PeloTingido } from '../sim/camuflagem';
import type { Corpo } from '../sim/corpo';
import type { ChaoDasPatas } from '../sim/inclina_corpo';
import type { PontoXZ } from '../sim/passagem';
import type { PataNoChao } from '../sim/pegadas';
import type { JeitoDeVoar } from '../sim/voo';

/** O que o corpo fez neste quadro, com a raiz já no lugar. */
export interface Movimento {
  readonly dt: number;
  readonly corpo: Corpo;
  /** Ele se desloca com as próprias pernas. */
  readonly andando: boolean;
  /** Quanto andou neste quadro (m), e a velocidade amaciada (m/s), no plano do mapa. */
  readonly andou: number;
  readonly vel: number;
  /** Anda de costas. */
  readonly recua: boolean;
  /** Quanto do comprimento andado aparece no plano (1: sem inclinação). */
  readonly noPlano: number;
  /** Dá pé, e não está no ar: o que pousa marca. */
  readonly noChao: boolean;
  /** Boia. */
  readonly nada: boolean;
  /** Está deitado, dormindo. */
  readonly dorme?: boolean;
  /** Quanto do pulo já foi (0 a 1); `null`, fora dele. */
  readonly salto: number | null;
  /** Quanto o pulo ou a queda o põe acima do apoio (m). */
  readonly ar: number;
  /** A altura do chão em que ele se deita, no lugar da cena (m); `null` em cima de tronco, pedra ou lâmina. */
  readonly chaoEm: ((x: number, z: number) => number) | null;
  /** A altura do chão ou da água num lugar da cena (m), para quem voa. */
  readonly embaixo?: (x: number, z: number) => number;
  /** O voo: quanto dele ele já subiu (0 a 1), o jeito, quanto já foi do golpe da investida (0 a 1), quanto fecha as asas no rasante (0 a 1), quanto se inclina na curva (rad, positivo para a direita) e a que velocidade sobe (m/s); `null`, fora dele. */
  readonly voo: { readonly quanto: number; readonly jeito: JeitoDeVoar; readonly golpe?: number | null; readonly fecha?: number; readonly inclina: number; readonly sobe: number } | null;
  /** O impulso antes de levantar voo: agacha até 1, e estica as pernas até −0,5. */
  readonly impulso?: number;
  /** Apareceu neste lugar agora: não veio andando. */
  readonly surgiu: boolean;
  /** Do meio dele à coisa mais perto que o barra (m). */
  folga(): number;
  /** Onde a simulação o põe (m, cena), para onde olha (rad) e o chão sob ele. */
  readonly em: { readonly x: number; readonly z: number };
  readonly rumo: number;
  readonly chao: ChaoDasPatas;
}

/** O passo que se ouve: o ciclo da marcha (`batidas`, em `audio.json`), a fase dele (0 a 1), e o tom e a altura ao lado dos dos outros (1, iguais). */
export interface PassoQueSoa { readonly clipe: string; readonly fase: number; readonly taxa?: number; readonly ganho?: number }

export interface Ator {
  readonly root: THREE.Object3D;
  /** Do ponto mais baixo dele à raiz (m). */
  readonly foot: number;
  /** O que o salto da própria pose leva, com a raiz parada; sem ele, a raiz. */
  readonly meio?: THREE.Object3D;
  /** O comprimento do corpo agora (m). */
  comprimento(): number;
  /** Da cabeça à cauda (m): o de quem tem asa não conta a envergadura. */
  espinha(): number;
  /** Quanto do corpo vai à frente do ponto do jogo (m). */
  adiante(): number;
  /** Ele volta a ser o de agora: nada do que fazia antes de sair conta. */
  recomecar(): void;
  /** Antes de a raiz ir ao lugar do quadro. */
  soltar(dt: number, corpo: Corpo): void;
  /** Depois dela no lugar: a pose do quadro. Devolve o que pousou no chão. */
  mover(m: Movimento): PataNoChao[];
  /** `null` cala; `undefined`, ele não tem ciclo, e o passo conta pela distância. */
  passo(): PassoQueSoa | null | undefined;
  /** Os quatro pés, em `saida`; `false`, sem eles. Mundo. */
  pes(saida: readonly THREE.Vector3[]): boolean;
  /** A parte de baixo do corpo, em `saida`; `false`, sem ela. Mundo. */
  ventre(saida: THREE.Vector3): boolean;
  /** Onde está a boca, em `saida`; sem ela, o que ele segura fica à frente do corpo. Mundo. */
  boca?(saida: THREE.Vector3): boolean;
  /** Os pontos em que o corpo comprido encosta no chão agora, da cabeça à cauda; sem ele, o mato se abre só no ponto do jogo. Mundo. */
  deitado?(): readonly PontoXZ[];
  /** Onde está agora o que corta a água, a partir do ponto do jogo (m, mundo); sem ele, está nele. */
  balanco?(): PontoXZ;
  /** O pelo no estado do mundo: a neve em volta e a noite, de 0 a 1. */
  pelo(neve: number, noite: number): void;
  /** Aparece `vezes` maior que o de verdade na tela, em volta do meio do corpo; a sombra e tudo o que se mede nele ficam. Só quem voa o tem. */
  crescer?(vezes: number): void;
  /** As cores que ele copiou (`sim/camuflagem`), de quem as copia. */
  tingir?(pelo: Readonly<PeloTingido>): void;
}
