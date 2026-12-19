/**
 * R11 — FLORES NO VENTO (operador, 2026-12-17) — LÓGICA PURA.
 *
 * A flor das manchas balança como a grama baixa da MESMA altura, no MESMO
 * ponto (a flor não pode parecer solta do capim em volta):
 *
 * - **brisa, rajada e vento forte**: o vento por porte do capim
 *   (`PORTES.capim`, `ventoPorte`) com a altura da flor e a fase do
 *   capim no ponto (`x·0,45 + z·0,33`, a mesma da cerda) — lei da altura: a
 *   flor baixa anda pouco e rápido (ritmo 1,5/√h rad/s, ponta 0,35 × h);
 * - **sopro do bote**: B50f — a MESMA onda e mola da grama em volta
 *   (`sim/sopro_baixo`: dobra sem salto até ~0,2 s, volta balançando 2–3
 *   vezes em ~1,5 s, sopros seguidos somam), na escala da ponta da grama
 *   (`SOPRO_PONTA` × h, teto macio em `SOPRO_PONTA_TETO` × h).
 *
 * A conta mora no shader (`GLSL_FLOR_VENTO`, `florEmpurra`), gerado destas
 * constantes, e é usada pela camada `flores` da grama (`grama_view`) e pela
 * rasteira do cenário vivo (`cenario_vivo_view`), dentro do patch que cada
 * uma já tinha (nenhuma chamada nem passada a mais). Precisa do
 * `GLSL_VENTO_PORTE` declarado antes.
 */
import { PORTES } from './vento_porte';

/** O porte da flor: o do capim (a grama baixa em volta). */
export const PORTE_FLOR = PORTES.capim;
/** Altura mínima (m) da conta, a mesma da grama. */
export const FLOR_ALTURA_MIN = 0.05;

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
