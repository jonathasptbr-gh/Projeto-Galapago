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
 * - **sopro do bote**: B50f — a MESMA onda e mola da grama em volta
 *   (`sim/sopro_baixo`: dobra sem salto até ~0,2 s, volta balançando 2–3
 *   vezes em ~1,5 s, sopros seguidos somam), na escala da ponta da grama
 *   (`SOPRO_PONTA` × h, teto macio em `SOPRO_PONTA_TETO` × h). Antes era a
 *   mola rápida do B41 (`MOLA_FOLHAS`), só com o sopro mais novo.
 *
 * O shader (`GLSL_FLOR_VENTO`, `florEmpurra`) repete a conta com os mesmos
 * números e é usado pela camada `flores` da grama (`grama_view`) e pela
 * rasteira do cenário vivo (`cenario_vivo_view`), dentro do patch que cada
 * uma já tinha (nenhuma chamada nem passada a mais). Precisa do
 * `GLSL_VENTO_PORTE` declarado antes.
 */
import { soproBaixoNaPonta } from './sopro_baixo';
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
 * O sopro do bote na ponta de uma flor de `altura` m (m, vetor xz): B50f, a
 * onda e mola da grama (`soproBaixoNaPonta`; `d` são os sopros do
 * `uSoproBaixo`, 8 números cada). `ligado` falso (o botão FLORES NO VENTO em
 * OFF): nada.
 */
export function soproNaFlor(d: ArrayLike<number>, x: number, z: number, altura: number, ligado = true): { x: number; z: number } {
  if (!ligado) return { x: 0, z: 0 };
  return soproBaixoNaPonta(d, x, z, Math.max(altura, FLOR_ALTURA_MIN));
}

const f3 = (n: number): string => n.toFixed(3);

/**
 * O mesmo em GLSL. `soproFlor(p, h)`: o sopro (B50f: o `soproPonta` da grama, m); `florEmpurra(p,
 * h)`: vento + sopro na ponta (m do mundo, xz). Usa `uVentoDir` e o
 * `GLSL_VENTO_PORTE` (declarados antes por quem inclui).
 */
export const GLSL_FLOR_VENTO = `vec2 soproFlor(vec2 p, float altura) {
  return soproPonta(p, max(altura, ${f3(FLOR_ALTURA_MIN)}));
}
float ventoFlor(vec2 p, float altura) {
  float fh = max(altura, ${f3(FLOR_ALTURA_MIN)});
  return clamp(${f3(PORTE_FLOR.flexivel)} * fh * ventoPorte(p, p.x * 0.45 + p.y * 0.33, ${f3(PORTE_FLOR.ritmo)} / sqrt(max(fh, ${f3(FLOR_ALTURA_MIN)})), fh), -${f3(PORTE_FLOR.teto)}, ${f3(PORTE_FLOR.teto)});
}
vec2 florEmpurra(vec2 p, float altura) {
  return uVentoDir * ventoFlor(p, altura) + soproFlor(p, altura);
}
`;
