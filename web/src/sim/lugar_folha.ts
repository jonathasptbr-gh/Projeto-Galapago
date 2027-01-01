/**
 * O LUGAR NA FOLHA: o código por vértice (`fo` da malha) que a oficina (`tools/flora/geometry.mjs`) e as plantas feitas
 * no jogo escrevem e `folha_recortada` lê para desenhar o contorno da folha no pixel.
 */

/** As formas que o jogo recorta, na ordem do número delas no shader (a primeira é 1). */
export const FORMAS_DA_FOLHA = ['oval', 'serrilha', 'lanca', 'fronde', 'espinho', 'larga', 'fita'] as const;
export type FormaDaFolha = (typeof FORMAS_DA_FOLHA)[number];

/** A forma, quanto vai do pé à ponta (em 1/12) e de que lado (0, 0,5 no meio, 1), num número só. Zero não é folha. */
export const lugarNaFolha = (forma: FormaDaFolha, t: number, lado: number): number =>
  (FORMAS_DA_FOLHA.indexOf(forma) + 1) * 64 + Math.round(t * 12) * 3 + Math.round(lado * 2);

/** O caminho de volta: a forma (1 em diante; 0 não é folha), o quanto do pé à ponta e o lado. */
export function abrirLugar(codigo: number): { forma: number; t: number; lado: number } {
  const resto = codigo % 64;
  return { forma: Math.floor(codigo / 64), t: Math.floor(resto / 3) / 12, lado: (resto % 3) / 2 };
}
