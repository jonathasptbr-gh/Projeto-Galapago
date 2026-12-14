/**
 * COPAS NA LEI DA ALTURA (V3b, operador, 2026-12-14) — LÓGICA PURA.
 *
 * Antes a copa, o tronco e os frutos só liam a força do vento com a rajada
 * no animal (`uVentoForca`, igual para todas as árvores) e balançavam cada
 * um na sua fase. Agora leem também:
 *
 * - os **sopros de brisa** (`sim/brisas`) no lugar da árvore, pela lei da
 *   altura do V2c (`sim/resposta_altura`) com o fator contínuo de
 *   **rigidez** `RIGIDEZ_LENHOSA` (amplitude menor, amortecimento maior,
 *   volta mais rápida): a mancha de brisa que deita a grama empurra a copa
 *   um pouco, e a copa assenta antes da planta fina da mesma altura;
 * - o **vento forte em ondas** (`sim/vento_forte`, V3 parte 4): na frente e
 *   na tempestade o vaivém da árvore deixa de ser a fase própria dela e
 *   passa a acompanhar as ondas que correm no rumo do vento (as longas,
 *   pelo período da árvore) — nunca o bosque inteiro em uníssono.
 *
 * A copa continua **de pé** (T2b): o deslocamento é um só por árvore (só da
 * base da instância, nunca do vértice), então a copa translada inteira. O
 * tronco curva por baixo até a mesma translação no alto (`pesoNoTronco`,
 * reto e vertical no topo), e os frutos andam com a copa (a mesma conta).
 * O pêndulo das cortinas do salgueiro (`sim/pendulo`) segue por cima.
 *
 * O shader (`GLSL_VENTO_COPA`) repete estas contas com os mesmos números;
 * precisa do `GLSL_VENTO_PORTE` antes (uniformes `uBrisas`, `uVentoBase`,
 * `uVentoTime`, `uVentoDir`, e as funções `brisaResposta` e `ondasDoForte`).
 */

import { respostaBrisaEm } from './resposta_altura';
import { ondasDoForte } from './vento_forte';
import { BRISA_CHEIA, FORTE_FAIXA } from './vento_porte';

/** Rigidez das árvores (0 = haste fina, 1 = lenhoso), a mesma para toda espécie. */
export const RIGIDEZ_LENHOSA = 1;
/**
 * A altura (u do mundo) com que a árvore entra na lei: as escalas por
 * espécie (`ESCALA_ARVORE`) já levam as árvores a ~5–9 u; o shader da copa
 * não sabe a altura da malha, então usa esta (contínua, sem tabela).
 */
export const ALTURA_COPA = 6;
/** Quanto a copa anda por unidade de altura e de resposta (como o `flexivel` do porte). */
export const COPA_FLEXIVEL = 0.08;
/** Teto do deslocamento da copa pela brisa (u do mundo). */
export const COPA_TETO = 0.25;
/** Altura (u do mundo) em que o tronco já anda com a copa inteira. */
export const TRONCO_ENCAIXE = 2.5;

function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}

/** O deslocamento (u do mundo, no rumo do vento) da copa pela brisa em (x, z). */
export function brisaNaCopa(brisas: ArrayLike<number>, x: number, z: number, forcaFundo: number): number {
  const fundo = clamp((Number.isFinite(forcaFundo) ? forcaFundo : 0) / BRISA_CHEIA, 0, 1);
  const r = respostaBrisaEm(brisas, x, z, ALTURA_COPA, RIGIDEZ_LENHOSA);
  return clamp(COPA_FLEXIVEL * ALTURA_COPA * r * fundo, -COPA_TETO, COPA_TETO);
}

/**
 * O vaivém (0,5..1) da árvore com base em (x, z): a fase própria de antes
 * (`0,75 + 0,25·sin(t + 0,45x + 0,33z)`) e, no vento forte, as ondas que
 * correm (`ondasDoForte`, pela altura da árvore). `ao`/`atravessa`: a
 * posição no rumo do vento e de través.
 */
export function ondaDaCopa(x: number, z: number, ao: number, atravessa: number, tempo: number, forcaFundo: number): number {
  const forte = clamp((forcaFundo - FORTE_FAIXA[0]) / (FORTE_FAIXA[1] - FORTE_FAIXA[0]), 0, 1);
  let osc = Math.sin(tempo + x * 0.45 + z * 0.33);
  if (forte > 0) osc += (2 * ondasDoForte(ao, atravessa, tempo, ALTURA_COPA) - 1 - osc) * forte;
  return 0.75 + 0.25 * osc;
}

/**
 * O balanço de antes, em unidades da MALHA (`world.makeLeafMaterial`): a
 * curva do tronco na altura da copa mais um tremor; `forca` é a de fundo
 * com a rajada no animal (`uVentoForca`), `y` a altura da base.
 */
export function balancoDaCopa(y: number, forca: number, tempo: number, x: number, z: number, onda: number): number {
  const hCopa = clamp(y / 6, 0, 1);
  const forcaTronco = clamp((forca - 0.35) / 1.2, 0, 1) * 0.85;
  return forcaTronco * hCopa * hCopa * onda + Math.sin(tempo * 1.6 + x * 0.5 + z * 0.4) * 0.1 * Math.min(forca, 1.6);
}

/** Quanto do deslocamento da copa o tronco leva na altura `y` (u do mundo acima da base): 0 no pé, 1 no encaixe, sem quina. */
export function pesoNoTronco(y: number): number {
  const s = clamp(y / TRONCO_ENCAIXE, 0, 1);
  return s * s * (3 - 2 * s);
}

const f4 = (n: number): string => n.toFixed(4);

/**
 * GLSL: `copaBrisa(p)` (u do mundo), `copaOnda(base)` (o vaivém, `base` no
 * mundo) e `copaPesoTronco(y)`. Usa `uVentoBase` (a força de fundo SEM a
 * rajada) para a brisa e o vento forte.
 */
export const GLSL_VENTO_COPA = `
float copaBrisa(vec2 p) {
  float cFundo = clamp(uVentoBase / ${f4(BRISA_CHEIA)}, 0.0, 1.0);
  float cR = brisaResposta(p, ${f4(ALTURA_COPA)}, ${f4(RIGIDEZ_LENHOSA)});
  return clamp(${f4(COPA_FLEXIVEL * ALTURA_COPA)} * cR * cFundo, -${f4(COPA_TETO)}, ${f4(COPA_TETO)});
}
float copaOnda(vec3 base) {
  float cForte = clamp((uVentoBase - ${f4(FORTE_FAIXA[0])}) / ${f4(FORTE_FAIXA[1] - FORTE_FAIXA[0])}, 0.0, 1.0);
  float cOsc = sin(uVentoTime + base.x * 0.45 + base.z * 0.33);
  if (cForte > 0.0) cOsc = mix(cOsc, 2.0 * ondasDoForte(base.xz, ${f4(ALTURA_COPA)}) - 1.0, cForte);
  return 0.75 + 0.25 * cOsc;
}
float copaPesoTronco(float y) {
  float s = clamp(y / ${f4(TRONCO_ENCAIXE)}, 0.0, 1.0);
  return s * s * (3.0 - 2.0 * s);
}
`;
