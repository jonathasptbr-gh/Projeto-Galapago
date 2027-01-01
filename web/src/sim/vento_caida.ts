/**
 * O VENTO NA ÁRVORE DEITADA — LÓGICA PURA.
 *
 * É a dobra da árvore em pé (`sim/dobra_arvore`), com o mesmo campo de vento, mas cada galho é a árvore dele: preso no tronco, que
 * é madeira no chão e não se mexe, e solto na ponta. O vento vem do mundo; o galho verga de través ao rumo dele, sem esticar.
 *
 * O que é do galho não depende do vento e vai num atributo (`aSolto`), feito uma vez por malha: xyz, do tronco ao ponto, com o
 * comprimento que está solto (zero no tronco, na touceira e no que o chão segura); w, o X do pé, onde se lê o vento: a copa e o
 * tronco da mesma árvore leem no mesmo lugar, e o galho e a folha presa nele andam juntos. O pé quase não sai do lugar na queda:
 * lida na ponta, a que tomba trocaria de célula do campo no caminho, aos trancos. O cartão de folha anda inteiro, sem se deformar.
 */
import { eixoDeitadoEm } from './arvore_deitada';
import { RECENTE } from './caidos_malha';
import { DOBRA_ALTURA, PONTA_RAIO } from './dobra_arvore';
import { clamp, smoothstep } from './rng';

/** Um galho solto deste comprimento (m) verga na ponta como a copa em pé na `DOBRA_ALTURA`. */
export const GALHO_CHEIO = 2;
/** Até que X (u da deitada) é só tronco e touceira, e onde o galho já conta inteiro. */
const COMECA = [1.2, 2.6] as const;
/** A altura (u) até onde o chão e o capim seguram, e a em que já não seguram. */
const PRESO = [0.12, 0.9] as const;
/** O galho sobe para a ponta da árvore: nasce antes do ponto, nesta parte da distância ao tronco. Mais que isto, o que corre rente ao tronco estica. */
const NASCE_ANTES = 0.25;

/**
 * O `aSolto` da malha deitada `v`: cada unidade dela vale `k` da deitada, e a origem dela fica em `x0`. `folhas`: o `b` da copa em
 * cartões (4 números por vértice; o último é o sorteio do cartão, igual nele todo): o cartão inteiro tem a soltura do meio dele.
 */
export function solturaDe(v: ArrayLike<number>, x0 = 0, k = 1, folhas?: ArrayLike<number>): Float32Array {
  const n = v.length / 3, out = new Float32Array(n * 4);
  for (let de = 0, ate = 0; de < n; de = ate) {
    for (ate++; folhas && ate < n && folhas[ate * 4 + 3] === folhas[de * 4 + 3]; ate++);
    const meio = [0, 0, 0];
    for (let i = de * 3; i < ate * 3; i++) meio[i % 3] += (v[i] * k) / (ate - de);
    const x = meio[0] + x0, [, y, z] = meio, pe = clamp(x - NASCE_ANTES * Math.hypot(y - eixoDeitadoEm(x), z), 0, RECENTE.comprimento);
    const gx = x - pe, gy = y - eixoDeitadoEm(pe), l = Math.hypot(gx, gy, z);
    const solto = (Math.max(0, l - 1.5 * RECENTE.raio) * smoothstep(COMECA[0], COMECA[1], x) * smoothstep(PRESO[0], PRESO[1], y)) / (Math.max(l, 1e-6) * k);
    for (let i = de; i < ate; i++) out.set([gx * solto, gy * solto, z * solto, -x0 / k], i * 4);
  }
  return out;
}

const f4 = (n: number): string => n.toFixed(4);
/**
 * GLSL (depois do `GLSL_DOBRA_ARVORE`): `vec3 ventoNaCaida(vec4 solto, mat3 rot, vec3 baseMundo)` — o deslocamento do vértice, no
 * espaço da instância de matriz `rot` (giro, inclinação e escala igual nos três eixos). `baseMundo`: o pé.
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
