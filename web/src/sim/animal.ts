/**
 * O ANIMAL de um corpo, pelos dados (`dados/corpos.json`): o que os sistemas perguntam dele, sem saber qual é. Animal novo é um
 * bloco nos dados e a peça do desenho (`corpos/atores.ts`). Lógica pura.
 */
import DADOS from '../../../dados/corpos.json';
import type { DadosDoCasco } from './cascos';
import type { DadosDaCamuflagem } from './camuflagem';
import type { Limites } from './contato';
import type { DadosDoDesvio } from './desvio';
import type { DadosDoEmpurrao } from './empurrao';
import type { Apoios } from './inclina_corpo';
import type { DadosDaCurva, DadosDaInercia } from './peso_corpo';
import type { DadosDoVoo } from './voo';

export type Animal = Exclude<keyof typeof DADOS, '_leia' | 'realce'>;
/** Na ordem do menu: o primeiro é o que ele traz escolhido. */
export const ANIMAIS: readonly Animal[] = (Object.keys(DADOS) as (keyof typeof DADOS)[]).filter((k): k is Animal => k !== '_leia' && k !== 'realce');

export interface Medidas {
  readonly nome: string;
  /** A régua do corpo (1: o lobo adulto): multiplica os limites do contato e do pulo, a fundura do nado, as pernas e o rastro na água. */
  readonly porte: number;
  /** O peso de quem carrega ou arremessa: dele saem os limites da boca e o quanto a testa joga. */
  readonly kg?: number;
  /** Os limites do contato que não seguem o porte (m). */
  readonly contato?: Partial<Limites>;
  /** Do chão ao alto dele, ao ponto que a câmera segue e ao que o dedo toca (m). */
  readonly alto_m: number;
  readonly meio_m: number;
  readonly toque_m: number;
  /** A que largura o mato se abre, e com que força o passo marca a neve e a lama (1: o lobo). */
  readonly abre: number;
  /** Quanto da neve do lugar o ergue (0: pisa na terra). */
  readonly sobre_neve: number;
  /** Quanto ele é percebido (1: o lobo): multiplica as distâncias do susto (`percepcao.ts`). */
  readonly notoriedade: number;
  /** Quem copia as cores do chão (`camuflagem.ts`). */
  readonly camuflagem?: DadosDaCamuflagem;
  /** A velocidade dele sem correr, em partes da do lobo; a corrida é a mesma. Sem ela, 1. */
  readonly trote?: number;
  /** O ritmo com que ele vira, e a altura e o comprimento do pulo, em partes dos do lobo. Sem eles, 1. Com `so_andando`, os dois toques parado não o fazem pular; `pausa_s`, quanto ele espera entre um pulo pedido e outro (sem ela, a de acoes.json). */
  readonly vira?: number;
  readonly pulo?: { readonly alto?: number; readonly longo?: number; readonly so_andando?: boolean; readonly pausa_s?: number };
  /** O pesado não gira no próprio eixo: faz um arco, e correndo demora a pegar e a frear (`peso_corpo.ts`). */
  readonly curva?: DadosDaCurva;
  readonly inercia?: DadosDaInercia;
  /** Do ponto do jogo às patas da frente, às de trás e às de lado (m), de quem não as tem onde o porte diz. */
  readonly apoios_m?: Apoios;
  /** Correndo, contorna o que vem pela frente (`desvio.ts`); sem ele, bate. */
  readonly desvia?: DadosDoDesvio;
  /** Empurra o que está solto e, correndo, derruba a árvore pequena e bate no que é grande demais (`corpo_forca.ts`). */
  readonly empurra?: DadosDoEmpurrao;
  /** Parado, os dois toques firmam as patas por este tempo: nada o tira do lugar. */
  readonly firma?: { readonly dura_s: number };
  /** A pata que abre buraco no chão, correndo e empurrando (`cascos.ts`). */
  readonly casco?: DadosDoCasco;
  /** Anda por cima do que é mais baixo que `contato.passaPorCima`, em vez de o atravessar. */
  readonly sobe_no_baixo?: boolean;
  /** Passa por baixo do tronco caído. */
  readonly sob_tronco?: boolean;
  /** O que lhe resta da marcha a nado (acima de 1, ele nada mais depressa do que anda); sem ele, o de todos. */
  readonly nado?: number;
  /** Quem voa, baixo e pelo caminho do chão (`voo.ts`). */
  readonly voo?: DadosDoVoo;
}
export const medidasDe = (animal: Animal): Medidas => DADOS[animal].medidas as Medidas;
