/**
 * QUANTO O ANIMAL É PERCEBIDO (docs/guias/percepcao.md#notoriedade): a `notoriedade` dele (`dados/corpos.json`; o lobo é 1) multiplica
 * toda distância em que alguém o nota chegar ou o quer longe para voltar. O abalo (baque, fogo, árvore que cai, vento do bote)
 * não passa por aqui. Lógica pura.
 */
export interface Percebido {
  /** Sem ela, 1. */
  readonly notoriedade?: number;
}

/** A distância (m) dos dados, medida no lobo, para quem chega agora. */
export const percebeA = (quem: Percebido, m: number): number => m * (quem.notoriedade ?? 1);
