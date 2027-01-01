import type { Colisor } from './contato';
import { apoio, apoios, eMargem } from './travessia';
import { type Vec2, add, dot, mul, normalized, sub } from './vec';

/**
 * O TRILHO — como as ajudas do caminho servem a quem a leva pela direção (docs/guias/criatura.md#joystick-invisível):
 * um caminho curto e reto para onde o dedo aponta, refeito a cada passo, que ela anda com as peças do caminho de verdade
 * (contorno, pulo, pontes). Aqui, a forma dele e os limites; quem o anda é o `Corpo`. Puro.
 */
export interface Trilho {
  /** A direção em que o contorno em curso começou: o dedo que vira mais que `VIRA` desta recomeça tudo. */
  rumo: Vec2;
  /** Ele vai por uma travessia ou tronco-ponte, e fica até ela passar, e se ela já subiu. */
  preso: boolean;
  subiu: boolean;
  /** Há quanto tempo (s), em cima da ponte, o dedo aponta para fora dela. */
  deLado: number;
  /** Quanto (px) ela ainda anda antes de procurar outra ponte. */
  falta: number;
  /** Quanto (px) ela andaria desde que avançou pela última vez, e até onde tinha ido. */
  sem: number;
  ate: number;
}

/** Até onde (m) o trilho vai: a margem de lá do rio que se atravessa. */
export const TRILHO_M = 16;
/** O cosseno do quanto o dedo vira (25°) para ela largar o contorno em curso. */
export const VIRA = Math.cos((25 * Math.PI) / 180);
/** A volta mais comprida (m) que ela dá sozinha; além dela, para e espera o dedo. */
export const VOLTA_MAX_M = 10;
/** Quanto (m) ela anda entre uma procura de ponte e outra, e depois de largar a que não alcançou. */
export const PROCURA_M = 0.25;
export const LARGOU_M = 4;
/** Em cima da ponte: o cosseno (60°) até onde o dedo ainda segue ao longo dela, e quanto tempo (s) ele aponta para fora até ela descer. */
const AO_LONGO = 0.5;
export const DE_LADO_S = 0.6;
/** Quanto (m) o trilho passa da ponta da ponte. */
const ALEM_M = 2;

/** O trilho reto por `p`, no rumo `u`: começa `atras` px antes dela e vai até `px` px adiante. */
export function reto(p: Vec2, u: Vec2, atras: number, adiante: number): Vec2[] {
  return [sub(p, mul(u, atras)), add(p, mul(u, adiante))];
}

/** De pé na ponte `t` (na de pedras, no apoio `k`), o trilho por ela para o lado do dedo; `null` se ele aponta para fora. */
export function pelaPonte(t: Colisor, k: number, p: Vec2, u: Vec2, pxPorM: number): Vec2[] | null {
  const eixo = normalized(sub(t.b, t.a)), ao = dot(u, eixo), vai = ao < 0 ? -1 : 1;
  if (Math.abs(ao) < AO_LONGO) return null;
  const por: Vec2[] = [];
  if (t.passos) for (let j = k + vai; j >= 0 && j < apoios(t); j += vai) por.push({ ...apoio(t, j) });
  else por.push({ ...(vai < 0 ? t.a : t.b) });
  const fim = por.at(-1) ?? p;
  return [{ ...p }, ...por, add(fim, mul(t.passos && eMargem(t, k) && !por.length ? u : mul(eixo, vai), ALEM_M * pxPorM))];
}
