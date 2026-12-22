/**
 * BEIRA DE MATA (R6, resto da F3, 2026-12-13) — as peças grandes e poucas da
 * beira, que reaproveitam malhas que a flora já tem (nenhuma malha nova):
 *
 * - **Árvore inclinada sobre a água**: a árvore que nasce perto da água
 *   (`INCLINA_ALCANCE` u da linha d'água) tende a crescer para a luz aberta
 *   do rio; parte delas inclina 8–24° na direção da água (mais perto, mais
 *   inclinada e mais provável). A árvore é a mesma (tronco + copa), só girada.
 * - **Raízes na beira**: na frente da árvore inclinada, se a beira é uma
 *   parede (barranco), as raízes do R2 pendem dela.
 * - **Troncos caídos na curva de fora**: a correnteza escava a margem de fora
 *   da curva e derruba árvores — o tronco caído do asset deita da beira para
 *   dentro do rio, a ponta de dentro mais baixa. Mais onde há mata.
 *
 * Puro e determinístico: o sorteio sai da posição de mundo (a árvore, ou a
 * célula de `PASSO_TRONCO` u), então o mesmo ponto sai igual em qualquer
 * chunk. A direção da água é o gradiente da distância à linha d'água
 * (`aguaComBordaEm().borda`, + dentro da água).
 */

import { hash2 } from './ruido';
import { mataEm } from './beira_plantas';
import caidasJson from '../../../../dados/caidas.json';

/** A distância (com sinal) à linha d'água e a água do ponto. */
export type BordaEm = (x: number, z: number) => { agua: { tipo: string; nivel: number } | null; borda: number };
/** A curva da margem mais perto (+1 dentro, −1 fora; `margemVivaEm().curva`) e o barranco. */
export type CurvaEm = (x: number, z: number) => { curva: number; barranco: number; nivel: number };

/** Até onde da linha d'água (u, na terra) a árvore inclina. */
export const INCLINA_ALCANCE = 3;
/** Inclinação mínima e máxima (rad): ~8° e ~24°. */
export const INCLINA_MIN = 0.14;
export const INCLINA_MAX = 0.42;
/** Fração das árvores rente à água que inclinam (cai até 0 no alcance). */
export const INCLINA_PROB = 0.9;

/** Grade dos candidatos a tronco caído (u): no máximo um por célula. */
export const PASSO_TRONCO = 4;
/** Curva de fora a partir de quanto (`curva` ≤ −isto). */
export const TRONCO_CURVA = 0.3;
/** Probabilidade por célula na curva de fora (× a mata, que nunca zera). B49: `dados/caidas.json` (`rio.prob`; era 0,7). */
export const TRONCO_PROB = caidasJson.rio.prob;

const S_MATA = 73019;

function rampa(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Direção (unitária, no plano) para a água: o gradiente da borda. `null` se plano. */
export function rumoDaAgua(bordaEm: BordaEm, x: number, z: number): [number, number] | null {
  const e = 0.35;
  const gx = bordaEm(x + e, z).borda - bordaEm(x - e, z).borda;
  const gz = bordaEm(x, z + e).borda - bordaEm(x, z - e).borda;
  const l = Math.hypot(gx, gz);
  if (!(l > 1e-4) || !Number.isFinite(l)) return null;
  return [gx / l, gz / l];
}

export interface Inclinacao {
  /** Ângulo (rad) e direção (unitária) para onde o topo pende. */
  angulo: number;
  dx: number;
  dz: number;
  /** Distância (u) da árvore à linha d'água. */
  longe: number;
}

/** A árvore em `(x, z)` inclina para a água? */
export function inclinacaoDaArvore(bordaEm: BordaEm, x: number, z: number): Inclinacao | null {
  const { agua, borda } = bordaEm(x, z);
  const longe = -borda;
  if (agua || !(longe > 0.05) || longe > INCLINA_ALCANCE) return null;
  const qx = Math.floor(x * 16), qz = Math.floor(z * 16);
  const perto = 1 - rampa(1, INCLINA_ALCANCE + 0.4, longe);
  if (hash2(qx, qz, S_MATA) >= INCLINA_PROB * perto) return null;
  const rumo = rumoDaAgua(bordaEm, x, z);
  if (!rumo) return null;
  const t = hash2(qx, qz, S_MATA + 1);
  const angulo = INCLINA_MIN + (INCLINA_MAX - INCLINA_MIN) * (0.35 * t + 0.65 * perto * (0.5 + 0.5 * t));
  return { angulo, dx: rumo[0], dz: rumo[1], longe };
}

export interface TroncoNaAgua {
  /** A ponta da raiz, na terra (a origem da malha `Troncos_caidos`, que deita em +X). */
  x: number;
  z: number;
  /** Para onde o tronco aponta (unitária, para dentro do rio). */
  dx: number;
  dz: number;
  /** Quanto a ponta de dentro desce (rad). */
  angulo: number;
  escala: number;
  /** Nível da água do rio (a ponta de dentro afunda até ~ele). */
  nivel: number;
}

/**
 * Troncos caídos na curva de fora dos rios, no retângulo `[x0, x1) × [z0, z1)`
 * (a raiz do tronco dentro dele). `alturaChao` dá a altura da raiz e a
 * inclinação: o tronco sai do chão da beira e a ponta desce até a água.
 */
export function troncosNaCurva(
  x0: number, z0: number, x1: number, z1: number, semente: number,
  bordaEm: BordaEm, curvaEm: CurvaEm, alturaChao: (x: number, z: number) => number,
): TroncoNaAgua[] {
  const out: TroncoNaAgua[] = [];
  const s = (S_MATA + semente) | 0;
  // Uma célula de folga: o ponto anda até 2 u para a água e pode entrar no
  // retângulo vindo da célula vizinha (cada tronco fica num chunk só).
  const i0 = Math.floor(x0 / PASSO_TRONCO) - 1, i1 = Math.ceil(x1 / PASSO_TRONCO) + 1;
  const k0 = Math.floor(z0 / PASSO_TRONCO) - 1, k1 = Math.ceil(z1 / PASSO_TRONCO) + 1;
  for (let i = i0; i < i1; i++) {
    for (let k = k0; k < k1; k++) {
      // O ponto da célula; depois anda até a linha d'água (até 2 u).
      let x = (i + 0.2 + 0.6 * hash2(i, k, s + 2)) * PASSO_TRONCO;
      let z = (k + 0.2 + 0.6 * hash2(i, k, s + 3)) * PASSO_TRONCO;
      let { agua, borda } = bordaEm(x, z);
      if (agua || borda < -2.5) continue;
      const rumo = rumoDaAgua(bordaEm, x, z);
      if (!rumo) continue;
      // A raiz fica ~0,7 u terra adentro da linha d'água.
      const anda = -borda - 0.7;
      x += rumo[0] * anda;
      z += rumo[1] * anda;
      if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
      ({ agua, borda } = bordaEm(x, z));
      if (agua || borda < -1.2) continue;
      const mv = curvaEm(x, z);
      if (!(mv.curva <= -TRONCO_CURVA) || !Number.isFinite(mv.nivel)) continue;
      // Um pouco de desvio do rumo (o tronco não cai perpendicular sempre).
      const desvio = (hash2(i, k, s + 6) - 0.5) * 0.9;
      const c = Math.cos(desvio), sn = Math.sin(desvio);
      const dx = rumo[0] * c - rumo[1] * sn, dz = rumo[0] * sn + rumo[1] * c;
      // A água à frente do tronco é rio (não lago): 1,5 u adiante.
      const frente = bordaEm(x + dx * 1.5, z + dz * 1.5).agua;
      if (!frente || frente.tipo !== 'rio') continue;
      const mata = mataEm(x, z, semente);
      const p = TRONCO_PROB * rampa(TRONCO_CURVA, 0.6, -mv.curva) * (0.25 + 0.75 * mata);
      if (hash2(i, k, s + 4) >= p) continue;
      const escala = 0.8 + 0.3 * hash2(i, k, s + 5);
      // A ponta (a ~3 u) desce até um pouco abaixo do nível: o tronco afunda.
      const queda = alturaChao(x, z) - (mv.nivel - 0.12);
      const angulo = Math.max(0.03, Math.min(0.35, Math.atan2(queda, 3 * escala)));
      out.push({ x, z, dx, dz, angulo, escala, nivel: mv.nivel });
    }
  }
  return out;
}
