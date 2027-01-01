/**
 * O ENTALHE (VF1e) — LÓGICA PURA: o corte único que os golpes abrem no tronco de pé e aprofundam até derrubar.
 *
 * O fundo dele é o topo do toco, sempre na mesma altura. O teto é um plano inclinado que sobe do fundo do corte à casca: mais
 * golpes o levam mais para dentro, e a boca cresce com ele. Cada lado de onde veio golpe tem o seu plano, e o que já se cortou
 * de um lado conta para o vizinho (pelo cosseno): dois golpes quase do mesmo lado aprofundam um corte só; os de lados opostos
 * se encontram no meio. Quando a árvore cai, o plano atravessa o tronco.
 */
import { direcaoLocal } from './curva_arvore';

/** O entalhe de um golpe: para onde ele ia (rad, `x = cos`, `z = sen`) e quanto do raio do tronco abriu (u). */
export type Entalhe = readonly [rumo: number, fundo: number];
/** Um fuste no corte: o meio e o raio (u da malha em pé). */
export interface Fuste { x: number; z: number; r: number }
/** O teto do corte de um lado: em `(x, z)` ele está a `sobe · (x·nx + z·nz − d)` do fundo; `n` aponta para a boca, onde chega a `boca`. */
export interface Teto { nx: number; nz: number; d: number; sobe: number; boca: number }

/** Quanto o teto sobe por unidade para fora, e até que parte da grossura o corte vai com a árvore de pé. */
const ABRE = 0.55, DE_PE = 0.86;

/** O teto que entra `parte` (0..1) da grossura dos fustes, com a boca virada para `(nx, nz)`. */
export function tetoEm(fustes: readonly Fuste[], nx: number, nz: number, parte: number): Teto {
  const ate = Math.max(...fustes.map((f) => f.x * nx + f.z * nz + f.r)), de = Math.min(...fustes.map((f) => f.x * nx + f.z * nz - f.r));
  return { nx, nz, d: ate - (ate - de) * parte, sobe: ABRE, boca: ABRE * (ate - de) * parte };
}

/** Os tetos do corte de uma árvore de giro `giro` (rad) e raio `raio` (u) com estes entalhes; `caiu`: o corte já a atravessa. */
export function tetosDoEntalhe(entalhes: readonly Entalhe[], raio: number, giro: number, fustes: readonly Fuste[], caiu = false): Teto[] {
  const total = entalhes.reduce((s, e) => s + e[1], 0), cabe = caiu ? 1 / total : Math.min(1 / raio, DE_PE / total), rumos = new Map<number, number>();
  for (const [rumo] of entalhes) rumos.set(rumo, entalhes.reduce((s, [r, fundo]) => s + fundo * Math.max(0, Math.cos(r - rumo)), 0));
  return [...rumos].map(([rumo, fundo]) => {
    const [x, z] = direcaoLocal(Math.cos(rumo), Math.sin(rumo), giro);
    return tetoEm(fustes, -x, -z, fundo * cabe);
  });
}

/** Quanto cada teto passa do fundo do corte em `(x, z)`: negativo, onde não chegou. */
export const passaDoFundo = (t: Teto, x: number, z: number): number => t.sobe * (x * t.nx + z * t.nz - t.d);
/** A altura do teto sobre o fundo do corte em `(x, z)`; 0, onde a madeira está inteira. */
export const alturaDoTeto = (tetos: readonly Teto[], x: number, z: number): number => tetos.reduce((h, t) => Math.max(h, Math.min(t.boca, passaDoFundo(t, x, z))), 0);
/** O ponto a `y` acima do fundo do corte, num tronco inteiro, depois de aberto: a base vai ao teto, e a casca logo acima dela cede. */
export function abrir(tetos: readonly Teto[], x: number, y: number, z: number): number {
  const ate = 2 * tetos.reduce((h, t) => Math.max(h, t.boca), 0);
  return y < -1e-6 || y >= ate ? y : y + alturaDoTeto(tetos, x, z) * (1 - y / ate);
}
