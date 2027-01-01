/**
 * O VENTO NA ÁRVORE DEITADA — LÓGICA PURA.
 *
 * É a dobra da árvore em pé (`sim/dobra_arvore`), com o mesmo campo de vento, mas cada galho é a árvore dele: preso no tronco, que
 * é madeira no chão e não se mexe, e solto na ponta. O vento vem do mundo; o galho verga de través ao rumo dele, sem esticar.
 *
 * O que é do galho não depende do vento e vai num atributo (`aSolto`), feito uma vez por malha: xyz, do tronco ao ponto, com o
 * comprimento que está solto (zero no tronco, na touceira e no que o chão segura); w, o X do meio da copa, onde se lê o vento: a
 * copa e o tronco da mesma árvore leem no mesmo lugar, e o galho e a folha presa nele andam juntos.
 */
import { eixoDeitadoEm } from './arvore_deitada';
import { RECENTE } from './caidos_malha';
import { DOBRA_ALTURA, PONTA_RAIO } from './dobra_arvore';
import { clamp, smoothstep } from './rng';

/** Um galho solto deste comprimento (m) verga na ponta como a copa em pé na `DOBRA_ALTURA`. */
export const GALHO_CHEIO = 2;
/** Até que X (u da deitada) é só tronco e touceira, e onde o galho já conta inteiro. */
const COMECA = [1.2, 2.2] as const;
/** A altura (u) até onde o chão e o capim seguram, e a em que já não seguram. */
const PRESO = [0.12, 0.6] as const;
/** O galho sobe para a ponta da árvore: nasce antes do ponto, nesta parte da distância ao tronco. */
const NASCE_ANTES = 0.7;

/** O `aSolto` da malha deitada `v`: cada unidade dela vale `k` da deitada, e a origem dela fica em `x0`. */
export function solturaDe(v: ArrayLike<number>, x0 = 0, k = 1): Float32Array {
  const out = new Float32Array((v.length / 3) * 4), meio = (RECENTE.centroCopa - x0) / k;
  for (let i = 0, o = 0; i < v.length; i += 3, o += 4) {
    const x = v[i] * k + x0, y = v[i + 1] * k, z = v[i + 2] * k, pe = clamp(x - NASCE_ANTES * Math.hypot(y - eixoDeitadoEm(x), z), 0, RECENTE.comprimento);
    const gx = x - pe, gy = y - eixoDeitadoEm(pe), l = Math.hypot(gx, gy, z);
    const solto = (Math.max(0, l - 1.5 * RECENTE.raio) * smoothstep(COMECA[0], COMECA[1], x) * smoothstep(PRESO[0], PRESO[1], y)) / (Math.max(l, 1e-6) * k);
    out.set([gx * solto, gy * solto, z * solto, meio], o);
  }
  return out;
}

const f4 = (n: number): string => n.toFixed(4);
/**
 * GLSL (depois do `GLSL_DOBRA_ARVORE`): `vec3 ventoNaCaida(vec4 solto, mat3 rot, vec3 baseMundo)` — o deslocamento do vértice, no
 * espaço da instância de matriz `rot` (giro, inclinação e escala igual nos três eixos). `baseMundo`: o meio da copa.
 */
export const GLSL_VENTO_CAIDA = `
vec3 ventoNaCaida(vec4 cSolto, mat3 cRot, vec3 cBase) {
  vec3 cG = cRot * cSolto.xyz;
  float cL = length(cG);
  if (cL < 0.01) return vec3(0.0);
  vec4 cArv = dobraDaArvoreK(cBase, 1.0);
  vec3 cM = dobraNoMundo(cL * ${f4(DOBRA_ALTURA / GALHO_CHEIO)}, cL * ${f4(PONTA_RAIO / GALHO_CHEIO)}, cArv);
  // O galho não estica nem encolhe: anda só de través ao rumo dele, e a ponta desce o que o arco pede.
  vec3 cU = cG / cL;
  cM = vec3(cM.x, 0.0, cM.z);
  cM -= cU * dot(cM, cU);
  cM -= cU * (0.6667 * dot(cM, cM) / max(cL, 0.5));
  return (cM * cRot) / dot(cRot[0], cRot[0]);
}
`;
