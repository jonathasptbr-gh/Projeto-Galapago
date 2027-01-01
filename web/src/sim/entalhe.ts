/**
 * O ENTALHE (VF1e) — LÓGICA PURA: o corte único que os golpes abrem no tronco de pé e aprofundam até derrubar.
 *
 * O fundo dele é o topo do toco, sempre na mesma altura. O teto é um plano inclinado que sobe do fundo do corte à casca: mais
 * golpes o levam mais para dentro, e a boca cresce com ele. Cada lado de onde veio golpe tem o seu plano, e o que já se cortou
 * de um lado conta para o vizinho (pelo cosseno): dois golpes quase do mesmo lado aprofundam um corte só; os de lados opostos
 * se encontram no meio. Quando a árvore cai, o plano atravessa o tronco.
 */
import { direcaoLocal } from './curva_arvore';
import { smoothstep } from './rng';
import type { V3 } from './v3';

/** O entalhe de um golpe: para onde ele ia (rad, `x = cos`, `z = sen`) e quanto do raio do tronco abriu (u). */
export type Entalhe = readonly [rumo: number, fundo: number];
/** Um fuste no corte: o meio e o raio (u da malha em pé). `sobe`: os dele a `y` do corte, de baixo para cima; sem ela, não afina. */
export interface Fuste { x: number; z: number; r: number; sobe?: readonly (Fuste & { y: number })[] }
/** O fuste a `y` do corte: o tronco afina e se inclina já na altura da boca. */
export function fusteEm(f: Fuste, y: number): Fuste {
  let a: Fuste & { y: number } = { ...f, y: 0 };
  for (const b of f.sobe ?? []) {
    if (y < b.y) { const u = Math.max(0, y - a.y) / (b.y - a.y); return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, r: a.r + (b.r - a.r) * u }; }
    a = b;
  }
  return a;
}
/** O fuste mais perto de `(x, z)`, em raios dele. */
export const fusteDe = <F extends Fuste>(fustes: readonly F[], x: number, z: number): F =>
  fustes.reduce((d, o) => (Math.hypot(x - o.x, z - o.z) / o.r < Math.hypot(x - d.x, z - d.z) / d.r ? o : d));
/** O teto do corte de um lado: em `(x, z)` ele está a `sobe · (x·nx + z·nz − d)` do fundo; `n` aponta para a boca, onde chega a `boca`. */
export interface Teto { nx: number; nz: number; d: number; sobe: number; boca: number }

/** Quanto o teto sobe por unidade para fora, e até que parte da grossura o corte vai com a árvore de pé. */
const ABRE = 0.55, DE_PE = 0.86;
/** Quantas vezes se acerta o ponto que anda para o lado com a grossura do tronco na altura a que o teto o leva. */
export const ACHA = 6;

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
/** O ponto a `y` acima do fundo do corte, num tronco inteiro, depois de aberto: a base vai ao teto, com a grossura do tronco ali, e a casca logo acima dela cede. */
export function abrir(tetos: readonly Teto[], fustes: readonly Fuste[], x: number, y: number, z: number): V3 {
  const ate = 2 * tetos.reduce((h, t) => Math.max(h, t.boca), 0);
  if (y < -1e-6 || y >= ate) return [x, y, z];
  const f = fusteDe(fustes, x, z), de = fusteEm(f, y), junto = 1 - smoothstep(1.5, 3, Math.hypot(x - f.x, z - f.z) / f.r);
  const p: V3 = [x, y, z];
  for (let n = 0; n < ACHA; n++) {
    p[1] = y + alturaDoTeto(tetos, p[0], p[2]) * (1 - y / ate);
    const s = fusteEm(f, p[1]), k = s.r / de.r;
    p[0] = x + junto * (s.x + (x - de.x) * k - x);
    p[2] = z + junto * (s.z + (z - de.z) * k - z);
  }
  return p;
}
