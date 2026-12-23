/**
 * GRAMA BAIXA ABRINDO COMO A ALTA (V3, operador, 2026-12-14) — LÓGICA PURA.
 *
 * Até o V2c a grama baixa (o campo, até ~0,45 u) tinha outro sistema na
 * passagem: a pegada `A` do splat GIRAVA a lâmina inteira pela base, de uma
 * vez, a cada carimbo da pata, na direção do gradiente de `A` (texel de
 * 0,5 u) — "muito travado". A alta (V1, `sim/passagem`) abre no próprio
 * vértice, para fora do animal, numa mola que abre na hora e volta com um
 * balanço curto.
 *
 * Agora a baixa usa o MESMO sistema da alta, na proporção dela:
 *
 * - **abre como a alta**: a mesma passagem (`Passagem.empurraoEm`, dobra por
 *   contato e mola) empurra a ponta para fora do animal, até
 *   `aberturaBaixa(h)` u — o deslocamento que a trilha penteada já dava na
 *   ponta (a dobra `DOBRA_TRILHA` com o teto `DESLOCA_TRILHA`), então a
 *   intensidade é a da grama baixa, proporcional à altura;
 * - **fica aberta o mesmo tempo de hoje**: quando a mola da passagem solta
 *   (ela some em 1,6 s), quem segura o caminho aberto é a pegada `A` — a
 *   mesma memória, a mesma rampa (`ABRE_TRILHA`) e o mesmo deslocamento da
 *   ponta de antes (`pontaDaTrilha`), que decai com a meia-vida da pegada
 *   (`superficie.json`, `pisada.meia_vida_sem_neve_h`). A pegada só entra no
 *   que a mola deixou: `empurrao = passa·abre + fora·ponta·(1 − |passa|)` —
 *   na hora da passada é a mola (o carimbo da pata não dá tranco), depois
 *   é a pegada;
 * - **a lâmina mantém o comprimento**: a ponta anda de lado e desce o que a
 *   inclinação pede (`cos(asin(d/h))`), como antes; a ponta anda mais que a
 *   base (perfil `uv.y^1,5`, o da alta).
 *
 * O shader da grama (`grama_view.ts`) repete esta conta com os MESMOS
 * números (gerados daqui); a versão em TS é a que os testes medem.
 */

import { smoothstep } from './rng';

/** A7c: ângulo máximo da ponta penteada (rad, ~34°) com `abre` 1. */
export const DOBRA_TRILHA = 0.6;
/** A7b: a rampa da pegada `A` que abre a trilha (de, até). */
export const ABRE_TRILHA: readonly [number, number] = [0.02, 0.22];
/**
 * Distância (u) das amostras de `A` que dizem para que lado é fora do caminho.
 * É uma constante de shader (menos um uniform): perto o bastante para a borda
 * do caminho e longe o bastante para o gradiente não virar ruído de texel.
 */
export const PASSO_FORA = 0.35;
/** B16: teto do deslocamento da ponta penteada (u de mundo). */
export const DESLOCA_TRILHA = 0.22;
/**
 * V3b (operador, 2026-12-14: "mais rígida ao invés de ser tão maleável"): na
 * passada a ponta abre só esta fração da `aberturaBaixa` (a lâmina curta mal
 * se curva); o `passa` já vem da mola rígida e estreita
 * (`Passagem.empurraoBaixoEm`). O caminho que fica (a pegada) não muda.
 */
export const RIGIDEZ_BAIXA = 0.6;
/** B16: altura (u) em que a grama vira "alta" (de, até). */
export const GRAMA_ALTA: readonly [number, number] = [0.45, 0.7];

/** Quanto da trilha a pegada `A` abre (0..1): a rampa `ABRE_TRILHA`. Espelho do GLSL de `ABRE_GLSL` (`grama_view`). */
export function aberturaDaPegada(a: number): number {
  return smoothstep(ABRE_TRILHA[0], ABRE_TRILHA[1], Number.isFinite(a) ? a : 0);
}

/**
 * O ângulo da ponta (rad) para uma pegada que abre `k` (0..1): o menor entre a
 * dobra e o teto em distância. Espelho do GLSL de `pontaLimitada`.
 */
export function anguloDaPonta(k: number, h: number, abre = 1): number {
  const alt = Math.max(1e-3, h);
  return Math.min(abre * DOBRA_TRILHA * k, Math.asin(Math.min(1, DESLOCA_TRILHA / alt)));
}

/**
 * O deslocamento da ponta (u) que a pegada `A` segura numa grama de altura
 * `h` — o MESMO de antes do V3 (a lâmina girada pela base: `h·sin(ângulo)`).
 */
export function pontaDaTrilha(a: number, h: number, abre = 1): number {
  return Math.max(0, h) * Math.sin(anguloDaPonta(aberturaDaPegada(a), h, abre));
}

/** O quanto a mola da passagem abre a ponta da grama baixa (u): o máximo da trilha nessa altura. */
export function aberturaBaixa(h: number, abre = 1): number {
  return Math.max(0, h) * Math.sin(anguloDaPonta(1, h, abre));
}

/**
 * O empurrão (x, z em u de mundo) na ponta de uma grama BAIXA de altura `h`:
 * `passa` é o da passagem no ponto (`Passagem.empurraoBaixoEm`, comprimento ≤ 1),
 * `fora` a direção (unitária) para fora do caminho pelo gradiente de `A`, `a`
 * a pegada no ponto. Espelho do GLSL de `empurraBaixo`.
 * @soTeste cópia em TS da conta do shader; `tests/glsl_vento.test.ts` a compara com ele.
 */
export function empurraoBaixo(
  passa: readonly [number, number],
  fora: readonly [number, number],
  a: number,
  h: number,
  abre = 1
): [number, number] {
  const ab = aberturaBaixa(h, abre) * RIGIDEZ_BAIXA;
  const m = Math.min(1, Math.hypot(passa[0], passa[1]));
  const segura = pontaDaTrilha(a, h, abre) * (1 - m);
  return [passa[0] * ab + fora[0] * segura, passa[1] * ab + fora[1] * segura];
}

/**
 * Quanto a ponta desce para a lâmina manter o comprimento (fator de y na
 * ponta). Espelho do GLSL de `grama_view` (o `sqrt` do `gramaDB`).
 * @soTeste cópia em TS da conta do shader; `tests/glsl_vento.test.ts` a compara com ele.
 */
export function descidaDaPonta(d: number, h: number): number {
  const s = Math.min(1, Math.abs(d) / Math.max(1e-3, h));
  return Math.sqrt(1 - s * s);
}

const f3 = (n: number): string => n.toFixed(3);

/**
 * O mesmo em GLSL. `pontaLimitada(ang, h)` e `gramaAlta(h)` (de antes) e
 * `empurraBaixo(passa, fora, k, h, abre)` com `k` a rampa da pegada já
 * aplicada (`aberturaDaPegada`).
 */
export const GLSL_TRILHA_BAIXA = `float pontaLimitada(float ang, float h) {
  return min(ang, asin(min(1.0, ${f3(DESLOCA_TRILHA)} / max(h, 1e-3))));
}
float gramaAlta(float h) {
  return smoothstep(${f3(GRAMA_ALTA[0])}, ${f3(GRAMA_ALTA[1])}, h);
}
vec2 empurraBaixo(vec2 passa, vec2 fora, float k, float h, float abre) {
  float ab = h * sin(pontaLimitada(abre * ${f3(DOBRA_TRILHA)}, h)) * ${f3(RIGIDEZ_BAIXA)};
  float segura = h * sin(pontaLimitada(abre * ${f3(DOBRA_TRILHA)} * k, h)) * (1.0 - min(1.0, length(passa)));
  return passa * ab + fora * segura;
}
`;
