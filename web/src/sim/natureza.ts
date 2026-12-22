/**
 * Escala e canto do mapa de base (`X0`, `Z0`, `LARGURA`, `ALTURA`, a altura de
 * um nível) e a árvore da cena simples (espécies, altura do tronco e a
 * `Arvore` que o `world_gen` desenha).
 */

export const X0 = -23;
export const Z0 = -39;
export const LARGURA = 46;
export const ALTURA = 62;
/** Unidades de mundo por nível de regra; é também o y do piso do nível 1. */
export const ALTURA_NIVEL = 0.4;
export const ESPECIES = ['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro'] as const;
export type Especie = (typeof ESPECIES)[number];

/** Altura (u) do tronco de cada espécie na escala 1, até a copa. */
export const TRONCO_BASE: Readonly<Record<Especie, number>> = {
  mata: 3.0,
  tilia: 2.4,
  betula: 4.8,
  arvoreta: 1.4,
  salgueiro: 2.6,
};

export interface Arvore {
  x: number;
  z: number;
  yaw: number;
  escala: number;
  especie?: Especie;
  altura?: number;
  largura?: number;
  inclinacao?: number;
  direcao?: number;
  tom?: number;
  matiz?: number;
}
