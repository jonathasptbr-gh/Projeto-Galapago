/**
 * RT8: as colinas, barrancos, ravinas e desníveis do chão de fora da montanha
 * (`relevo_formas.ts`), fixos em todo mundo.
 */
export const RELEVO_NOVO = {
  /** @soTeste os testes desligam-nos para comparar com o chão sem eles. */
  ligada: true,
};


/**
 * DS11: a lâmina do rio recua no lado em que o chão sobe e avança no que ele
 * baixa (`hidrografia.fatorDaMargem`). Fixa.
 */
export const MARGEM_NO_CHAO = {
  /** @soTeste os testes desligam-na para comparar com o rio sem ela. */
  ligada: true,
};

/**
 * B60: onde uma água fica perto de outra mais baixa, o chão da margem da de
 * cima segura o nível dela e desce em barranco até a de baixo
 * (`hidrografia.margemFirme`). Fixa.
 */
export const MARGEM_FIRME = {
  /** @soTeste os testes desligam-na para comparar com a margem sem ela. */
  ligada: true,
};
