/**
 * PORTE DAS ÁRVORES (T1, pedido do operador em 2026-12-13) — faixas de
 * tamanho por regra, para a mata ter mudas, jovens, adultas, grandes e
 * anciãs, e o tronco caído ter de onde ter vindo.
 *
 * Regra, não lugar: cada árvore sorteia a faixa pela posição de mundo e pela
 * semente, com pesos do bioma (a mata fechada tem mais árvore grande e
 * anciã; o campo e a serra, mais jovens). Um ruído lento de ~28 u, a **idade
 * do bosque**, empurra o sorteio: há bosques velhos, de árvores grandes, e
 * capoeiras novas, de mudas — os portes se agrupam como numa mata de verdade.
 * Dentro da faixa, ±8% contínuo. Puro e determinístico (sem `Math.random`).
 *
 * A largura cresce um pouco mais que a altura (`LARGURA_EXPOENTE`): a
 * árvore anciã é também a de tronco mais grosso.
 */

import { hash2, ruidoValor } from './ruido';

/** As faixas, da muda à anciã: multiplicador da altura da árvore. */
export const FAIXAS_PORTE = [0.6, 0.85, 1.1, 1.45, 1.9] as const;
export const NOMES_PORTE = ['muda', 'jovem', 'adulta', 'grande', 'anciã'] as const;
export type NomePorte = (typeof NOMES_PORTE)[number];

/** A largura (e o raio do tronco) cresce com porte^isto. */
export const LARGURA_EXPOENTE = 1.15;
/** Variação contínua dentro da faixa (±). */
export const PORTE_JITTER = 0.08;
/** Escala do ruído da idade do bosque (u). */
export const ESCALA_BOSQUE = 28;
/** Quanto a idade do bosque desloca o sorteio da faixa (0 = nada). */
export const PESO_BOSQUE = 0.4;

/** Pesos das faixas por bioma (somam 1). */
export const PESOS_PORTE: Readonly<Record<string, readonly number[]>> = {
  floresta: [0.08, 0.2, 0.34, 0.26, 0.12],
  margem: [0.1, 0.26, 0.36, 0.2, 0.08],
  planicie: [0.14, 0.3, 0.34, 0.16, 0.06],
  pantano: [0.18, 0.34, 0.32, 0.12, 0.04],
  montanha: [0.22, 0.36, 0.3, 0.1, 0.02],
};
const PESOS_PADRAO = PESOS_PORTE.planicie;

/**
 * Espécies de porte pequeno não chegam à faixa anciã (a arvoreta e o
 * salgueiro anciãos passariam a mata); o sorteio fica na maior faixa permitida.
 */
export const FAIXA_MAX: Readonly<Record<string, number>> = {
  arvoreta: 3,
  salgueiro: 3,
  macieira: 3,
  cerejeira: 3,
  pereira: 3,
};

const SAL_PORTE = 52007;
const SAL_PORTE_JITTER = 52013;
const SAL_BOSQUE = 52021;

/** Idade do bosque em 0..1 (lenta, ~`ESCALA_BOSQUE` u): 1 = mata velha. */
export function idadeDoBosque(x: number, z: number, semente: number): number {
  const s = semente | 0;
  return ruidoValor(x / ESCALA_BOSQUE + (s % 997) * 0.173, z / ESCALA_BOSQUE - (s % 991) * 0.131, SAL_BOSQUE);
}

export interface Porte {
  /** Índice em `FAIXAS_PORTE`. */
  faixa: number;
  /** Multiplicador da altura. */
  porte: number;
  /** Multiplicador da largura (`porte^LARGURA_EXPOENTE`). */
  largura: number;
}

/**
 * O porte da árvore da célula `(wx, wz)` (inteiros) no bioma, para a espécie
 * dada. A idade do bosque é lida na posição da árvore `(x, z)`.
 */
export function porteDaArvore(
  bioma: string, especie: string, wx: number, wz: number, x: number, z: number, semente: number,
): Porte {
  const pesos = PESOS_PORTE[bioma] ?? PESOS_PADRAO;
  const idade = idadeDoBosque(x, z, semente);
  // A idade desloca o sorteio: bosque velho puxa para as faixas altas.
  let u = hash2(wx, wz, SAL_PORTE) + (idade - 0.5) * 2 * PESO_BOSQUE;
  u = Math.min(0.9999, Math.max(0, u));
  let faixa = 0;
  let acc = 0;
  for (; faixa < pesos.length - 1; faixa++) {
    acc += pesos[faixa];
    if (u < acc) break;
  }
  faixa = Math.min(faixa, FAIXA_MAX[especie] ?? FAIXAS_PORTE.length - 1);
  const porte = FAIXAS_PORTE[faixa] * (1 + (hash2(wx, wz, SAL_PORTE_JITTER) - 0.5) * 2 * PORTE_JITTER);
  return { faixa, porte, largura: Math.pow(porte, LARGURA_EXPOENTE) };
}
