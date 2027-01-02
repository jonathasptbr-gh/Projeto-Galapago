/**
 * O QUE SE PEGA, E QUEM ANDA NÃO PULA (docs/guias/criatura.md#contato-e-pulo-automático-r7): o tronco caído e a pedra solta. Correndo ela
 * os pula; andando, chega até eles e para encostada, com a boca ao alcance, ou os contorna. A forma disso; quem anda é o `Corpo`. Puro, em px.
 */
import { type Colisor, distanciaAoEixo, tNoEixo } from './contato';
import { type Vec2, distance, dot, lerp, mul, normalized, sub, v2 } from './vec';

/** É tronco caído (com as raízes dele) ou pedra solta? A rocha presa no chão não tem `pe`, e o toco, que também não sai dali, é um ponto. */
export const sePega = (c: Colisor): boolean => c.tipo === 'tronco' || (c.tipo === 'raizes' && distance(c.a, c.b) > 0) || (c.tipo === 'pedra' && !!c.pe);

/** O cosseno (45°) até onde quem vai contra ele vai de frente, e para; mais de lado, é de raspão, e desliza. */
const DE_FRENTE = Math.SQRT1_2;
/** O traço que acaba a isto (m) de onde ela encosta acaba nele. */
const JUNTO_M = 0.4;
/** Mais longe que isto (m) de onde o traço acaba, o que a fez parar é outra coisa. */
const AO_LADO_M = 2;
/** De quanto em quanto (px) se olha o fim do traço. */
const CADA = 4;

/** O ponto do eixo de `c` mais perto de `p`. */
export const noEixo = (p: Vec2, c: Colisor): Vec2 => lerp(c.a, c.b, tNoEixo(p, c));

/** Encostada em `c`, em `p`, com o dedo para `u` (unitário): `null`, de frente, e fica; senão, para onde desliza. */
export function deRaspao(p: Vec2, u: Vec2, c: Colisor): { ao: Vec2; fora: Vec2 } | null {
  const fora = normalized(sub(p, noEixo(p, c))), entra = dot(u, fora);
  if (entra <= -DE_FRENTE) return null;
  const ao = v2(-fora.y, fora.x);
  return { ao: dot(ao, u) < 0 ? mul(ao, -1) : ao, fora };
}

/**
 * O traço acaba nele? O lugar do eixo junto do fim, ou `null`. `partes`: o tronco e as raízes dele; `traco(s)`: o ponto a `s` px de
 * arco, de `de` (onde ela vai) a `ate` (o fim); `corpo`: a meia largura dela. O que o cruza e segue, ou ainda está longe dele, não acaba.
 */
export function ondeAcaba(partes: readonly Colisor[], traco: (s: number) => Vec2, de: number, ate: number, corpo: number, pxPorM: number): Vec2 | null {
  const fim = traco(ate), falta = (p: Vec2, c: Colisor): number => distanciaAoEixo(p, c) - c.raio - corpo - JUNTO_M * pxPorM;
  const nele = partes.reduce((a, b) => (falta(fim, b) < falta(fim, a) ? b : a));
  if (falta(fim, nele) > 0) return null;
  for (let s = ate; s > de + pxPorM; s -= CADA) if (partes.every((c) => falta(traco(s), c) > 0)) return null;
  return noEixo(fim, nele);
}

/** Ela chegou: o passo de `de` a `a` quase não a leva mais para perto de `onde`, e está ao lado dele. */
export const chegouNele = (de: Vec2, a: Vec2, onde: Vec2, c: Colisor, corpo: number, pxPorM: number): boolean =>
  distance(de, onde) < c.raio + corpo + AO_LADO_M * pxPorM && distance(de, onde) - distance(a, onde) < 0.3 * distance(de, a) + 1e-3;
