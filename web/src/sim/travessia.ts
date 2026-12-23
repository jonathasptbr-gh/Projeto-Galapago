/**
 * PT1: a travessia de pedras no corpo. É uma ponte como o tronco caído
 * (`aderePonte` decide se o traço a segue), só que o chão dela são apoios
 * soltos: a margem, cada pedra e a outra margem. Aqui, a geometria e a escolha
 * do próximo apoio; quem pula é o `Corpo`. Puro.
 */
import { type Colisor, distanciaAoEixo } from './contato';
import { type Vec2, add, distance, dot, length, mul, normalized, sub } from './vec';

/** A que fração do raio do topo ela ainda pisa ao tomar impulso, e a que fração o pouso mais curto cai. */
export const BEIRA = 0.75;
export const POUSO = 0.7;
/** Quanto (m) da margem para dentro ela vai antes de saltar, e quanto antes do ponto da outra margem já é terra para o pouso. */
export const SAIDA_MARGEM_M = 0.3;
export const POUSO_MARGEM_M = 0.2;
/** Até quanto (m) da margem para dentro ela, que alcançou o dedo e passou do ponto, ainda volta à margem para saltar. */
export const BEIRA_MOLHADA_M = 0.8;
/** Quanto (m) o traço tem de estar mais perto de um apoio que do outro para ela trocar: o traço que ondula no meio não a faz ir e voltar. */
export const FOLGA_TROCA_M = 0.3;
/** Até onde (m) do ponto da margem ela é levada a ele, e de quão perto dele sai o salto. */
export const ENTRADA_M = 2;
export const PARTIDA_M = 0.5;

/** Quantos apoios: as duas margens e as pedras. */
export function apoios(t: Colisor): number {
  return (t.passos?.length ?? 0) + 2;
}

/** O centro do apoio `k`: 0 é a margem `a`; o último, a `b`. */
export function apoio(t: Colisor, k: number): Vec2 {
  return k <= 0 ? t.a : k > t.passos!.length ? t.b : t.passos![k - 1];
}

/** O apoio `k` é margem (terra)? */
export function eMargem(t: Colisor, k: number): boolean {
  return k <= 0 || k > t.passos!.length;
}

/** Quanto (px) o ponto está ao longo do eixo, da margem `a` para a `b`. */
export function aoLongo(p: Vec2, t: Colisor): number {
  return dot(sub(p, t.a), normalized(sub(t.b, t.a)));
}

/** A pedra (o apoio dela) em cujo topo o ponto está; 0, nenhuma. */
export function pedraEm(p: Vec2, t: Colisor): number {
  return t.passos!.findIndex((q) => distance(p, q) <= t.raio) + 1;
}

/** Em pé no apoio `k`, o ponto `p` ainda é ele? */
export function pisa(p: Vec2, t: Colisor, k: number, pxPorM: number): boolean {
  if (!eMargem(t, k)) return distance(p, apoio(t, k)) <= t.raio * BEIRA;
  const s = aoLongo(p, t);
  return (k <= 0 ? s : distance(t.a, t.b) - s) <= SAIDA_MARGEM_M * pxPorM;
}

export type Rumo = { acao: 'pula'; para: number; s: number } | { acao: 'sai'; s: number } | { acao: 'fica' };

/**
 * De pé no apoio `k`, o que o traço pede? `ponto(s)` é o traço no arco `s`, de
 * `de` a `ate`. Pula ao vizinho de que o traço fica mais perto; sai se antes
 * disso ele se afasta mais de `lateral` px; fica se ele acaba ali. Na margem, o
 * trecho dele em terra não conta como afastado.
 */
export function rumoNaTravessia(t: Colisor, k: number, ponto: (s: number) => Vec2, de: number, ate: number, lateral: number, pxPorM: number): Rumo {
  const aqui = aoLongo(apoio(t, k), t), n = apoios(t), folga = FOLGA_TROCA_M * pxPorM, passo = 0.1 * pxPorM;
  for (let s = de; ; s = Math.min(s + passo, ate)) {
    const p = ponto(s), q = aoLongo(p, t);
    if (distanciaAoEixo(p, t) > lateral && !(eMargem(t, k) && (k <= 0 ? q < 0 : q > aqui))) return { acao: 'sai', s };
    for (const j of [k - 1, k + 1]) {
      if (j >= 0 && j < n && Math.abs(q - aoLongo(apoio(t, j), t)) + folga < Math.abs(q - aqui)) return { acao: 'pula', para: j, s };
    }
    if (s >= ate) return { acao: 'fica' };
  }
}

/** Onde ela pousa no apoio `para`, saltando de `p` com alcance `alcance` (px): o meio dele ou, longe, até onde chega; `null` se nem à beira. */
export function pousoNoApoio(p: Vec2, t: Colisor, para: number, alcance: number, pxPorM: number): Vec2 | null {
  const c = apoio(t, para), d = distance(p, c), dentro = eMargem(t, para) ? POUSO_MARGEM_M * pxPorM : t.raio * POUSO;
  if (d <= alcance) return { ...c };
  return d - dentro > alcance ? null : add(p, mul(sub(c, p), alcance / d));
}

/**
 * Onde ela cai na água, tirada da pedra no rumo `dir`: sempre para o lado do
 * eixo, senão cairia na pedra vizinha, e fora do alcance do corpo dela. Perto
 * da margem que faz curva, o ponto que daria em terra troca pelo mais parecido
 * que a água cobre com folga.
 */
export function pontoNaAgua(p: Vec2, t: Colisor, dir: Vec2, corpoPx: number, forcaPx: number, molhado: (p: Vec2) => boolean): Vec2 {
  const u = normalized(sub(t.b, t.a)), n = { x: -u.y, y: u.x }, d = length(dir) > 1e-6 ? normalized(dir) : n;
  const lado = dot(d, n) < 0 ? -1 : 1, junto = Math.max(-0.6, Math.min(0.6, dot(d, u))), meio = aoLongo(p, t) < distance(t.a, t.b) / 2 ? 0.6 : -0.6;
  const em = (a: number, l: number, forca: number): Vec2 => {
    const r = add(mul(u, a), mul(n, l * Math.sqrt(1 - a * a)));
    let s = forca;
    while (distanciaAoEixo(add(p, mul(r, s)), t) < t.raio * 1.3 + corpoPx) s += 2;
    return add(p, mul(r, s));
  };
  for (const l of [lado, -lado]) for (const [a, f] of [[junto, Math.max(0, forcaPx)], [junto, 0], [0, 0], [meio / 2, 0], [meio, 0]]) {
    const q = em(a, l, f);
    if ([-1, 0, 1].every((k) => molhado(add(q, mul(u, k * t.raio))))) return q;
  }
  return em(junto, lado, 0);
}
