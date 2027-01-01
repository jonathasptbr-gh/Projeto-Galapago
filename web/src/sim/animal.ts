/**
 * O ANIMAL de um corpo, pelos dados (`dados/corpos.json`): o que os sistemas perguntam dele, sem saber qual é. Animal novo é um
 * bloco nos dados e a peça do desenho (`corpos/atores.ts`). Lógica pura.
 */
import DADOS from '../../../dados/corpos.json';

export type Animal = Exclude<keyof typeof DADOS, '_leia'>;

export interface Medidas {
  /** A régua do corpo (1: o lobo adulto): multiplica os limites do contato e do pulo, a fundura do nado, as pernas e o rastro na água. */
  readonly porte: number;
  /** Do chão ao alto dele, ao ponto que a câmera segue e ao que o dedo toca (m). */
  readonly alto_m: number;
  readonly meio_m: number;
  readonly toque_m: number;
}
export const medidasDe = (animal: Animal): Medidas => DADOS[animal].medidas;
