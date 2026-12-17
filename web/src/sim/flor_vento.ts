/**
 * R11 — FLORES NO VENTO (operador, 2026-12-17) — LÓGICA PURA.
 *
 * A flor das manchas balança como a grama baixa da MESMA altura, no MESMO
 * ponto (a flor não pode parecer solta do capim em volta):
 *
 * - **brisa, rajada e vento forte**: o vento por porte do capim
 *   (`PORTES.capim`, `balancoDaPonta`) com a altura da flor e a fase do
 *   capim no ponto (`x·0,45 + z·0,33`, a mesma da cerda) — lei da altura: a
 *   flor baixa anda pouco e rápido (ritmo 1,5/√h rad/s, ponta 0,35 × h);
 * - **sopro do bote**: a mola rápida do B41 (`MOLA_FOLHAS`: período 1,1 s,
 *   amortecimento 0,35), na escala da ponta da grama (`SOPRO_PONTA` × h, até
 *   `SOPRO_PONTA_TETO` × h): parte de zero, curva com um tempinho, volta com
 *   um pouco do outro lado e assenta — sem o pulso da crista do B38.
 *
 * O shader (`GLSL_FLOR_VENTO`, `florEmpurra`) repete a conta com os mesmos
 * números e é usado pela camada `flores` da grama (`grama_view`) e pela
 * rasteira do cenário vivo (`cenario_vivo_view`), dentro do patch que cada
 * uma já tinha (nenhuma chamada nem passada a mais). Precisa do
 * `GLSL_VENTO_PORTE` declarado antes.
 */
import { MOLA_FOLHAS, SOPRO_PONTA, SOPRO_PONTA_TETO, soproElasticoEm } from './sopro';
import { PORTES, balancoDaPonta } from './vento_porte';

/** O porte da flor: o do capim (a grama baixa em volta). */
export const PORTE_FLOR = PORTES.capim;
/** Altura mínima (m) da conta, a mesma da grama. */
export const FLOR_ALTURA_MIN = 0.05;

/** A fase do vaivém no ponto: a mesma da cerda e do cartão da grama. */
export function faseDaFlor(x: number, z: number): number {
  return x * 0.45 + z * 0.33;
}

/** Ritmo do vaivém (rad/s) de uma flor de `altura` m: o do capim da mesma altura. */
export function ritmoDaFlor(altura: number): number {
  return PORTE_FLOR.ritmo / Math.sqrt(Math.max(altura, FLOR_ALTURA_MIN));
}

/**
 * O deslocamento (m, no rumo do vento) da ponta de uma flor de `altura` m em
 * (x, z): é o `balancoDaPonta` do capim com a mesma altura e a mesma fase.
 * `brisa` é a resposta ao sopro da brisa com a MESMA altura (`respostaBrisaEm`).
 */
export function balancoDaFlor(
  altura: number, forca: number, tempo: number, x: number, z: number,
  ao = 0, rajada = 0, brisa = 0, atravessa = 0,
): number {
  return balancoDaPonta(PORTE_FLOR, Math.max(altura, FLOR_ALTURA_MIN), forca, tempo, ao, faseDaFlor(x, z), rajada, brisa, atravessa);
}

/**
 * O sopro do bote na ponta de uma flor de `altura` m (m, vetor xz): a mola
 * rápida do B41 na escala da ponta da grama. `ligado` falso (o botão FLORES
 * NO VENTO em OFF): nada.
 */
export function soproNaFlor(d: ArrayLike<number>, x: number, z: number, altura: number, ligado = true): { x: number; z: number } {
  if (!ligado) return { x: 0, z: 0 };
  const h = Math.max(altura, FLOR_ALTURA_MIN);
  const s = soproElasticoEm(d, x, z, MOLA_FOLHAS);
  let px = s.x * SOPRO_PONTA * h;
  let pz = s.z * SOPRO_PONTA * h;
  const l = Math.hypot(px, pz);
  const teto = SOPRO_PONTA_TETO * h;
  if (l > teto) {
    px *= teto / l;
    pz *= teto / l;
  }
  return { x: px, z: pz };
}

const f3 = (n: number): string => n.toFixed(3);
const f4 = (n: number): string => n.toFixed(4);

/**
 * O mesmo em GLSL. `soproFlor(p, h)`: o sopro pela mola (m); `florEmpurra(p,
 * h)`: vento + sopro na ponta (m do mundo, xz). Usa `uVentoDir` e o
 * `GLSL_VENTO_PORTE` (declarados antes por quem inclui).
 */
export const GLSL_FLOR_VENTO = `vec2 soproFlor(vec2 p, float altura) {
  float fh = max(altura, ${f3(FLOR_ALTURA_MIN)});
  vec2 s = soproElastico(p, ${f4(MOLA_FOLHAS.a)}, ${f4(MOLA_FOLHAS.wd)}, ${f4(MOLA_FOLHAS.entrada)}, ${f4(MOLA_FOLHAS.pico)}) * (${f4(SOPRO_PONTA)} * fh);
  float sl = length(s);
  float steto = ${f4(SOPRO_PONTA_TETO)} * fh;
  return sl > steto ? s * (steto / sl) : s;
}
float ventoFlor(vec2 p, float altura) {
  float fh = max(altura, ${f3(FLOR_ALTURA_MIN)});
  return clamp(${f3(PORTE_FLOR.flexivel)} * fh * ventoPorte(p, p.x * 0.45 + p.y * 0.33, ${f3(PORTE_FLOR.ritmo)} / sqrt(max(fh, ${f3(FLOR_ALTURA_MIN)})), fh), -${f3(PORTE_FLOR.teto)}, ${f3(PORTE_FLOR.teto)});
}
vec2 florEmpurra(vec2 p, float altura) {
  return uVentoDir * ventoFlor(p, altura) + soproFlor(p, altura);
}
`;
