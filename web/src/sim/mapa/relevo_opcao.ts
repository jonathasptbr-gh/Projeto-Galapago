/**
 * RT8: as colinas, barrancos, ravinas e desníveis do chão de fora da montanha
 * (`relevo_formas.ts`), fixos em todo mundo.
 * @soTeste desligam-nos para comparar com o chão sem eles.
 */
export const RELEVO_NOVO = { ligada: true };

/**
 * DS11: a lâmina do rio recua no lado em que o chão sobe e avança no que ele
 * baixa (`hidrografia.fatorDaMargem`). Fixa.
 * @soTeste desligam-na para comparar com o rio sem ela.
 */
export const MARGEM_NO_CHAO = { ligada: true };

/**
 * B60: onde uma água fica perto de outra mais baixa, o chão da margem da de
 * cima segura o nível dela e desce em barranco até a de baixo
 * (`hidrografia.margemFirme`). Fixa; só os testes e a busca do TELEPORTE
 * (`lamina_beira`) a desligam.
 */
export const MARGEM_FIRME = { ligada: true };
