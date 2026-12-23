/**
 * RT8: a opção RELEVO NOVO (⚙ › TESTES DA VERSÃO), desligada. Ligada, o chão
 * de fora da montanha ganha colinas, barrancos, ravinas e desníveis
 * (`relevo_formas.ts`). Muda o chão: quem a troca recarrega o jogo, e o Worker
 * recebe o mesmo valor. Desligada, o mundo é bit a bit o de sempre.
 */
export const RELEVO_NOVO = { ligada: false };

/**
 * DS11: a opção MARGEM SEGUE O CHÃO, desligada. Ligada, a lâmina do rio recua
 * no lado em que o chão sobe e avança no que ele baixa
 * (`hidrografia.fatorDaMargem`). Muda água e chão: também recarrega.
 */
export const MARGEM_NO_CHAO = { ligada: false };

/**
 * B60: a opção MARGEM FIRME, desligada. Ligada, onde uma água fica perto de
 * outra mais baixa o chão da margem da de cima segura o nível dela e desce em
 * barranco até a de baixo (`hidrografia.margemFirme`). Muda o chão: também
 * recarrega.
 */
export const MARGEM_FIRME = { ligada: false };
