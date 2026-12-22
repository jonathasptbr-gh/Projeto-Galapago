/**
 * Preferências e save no aparelho (`localStorage`). O armazenamento pode
 * faltar ou LANÇAR já na leitura do objeto: cookies bloqueados para o site no
 * Chrome (`SecurityError`), Firefox com o armazenamento desligado, aba
 * privada, PWA restrito, cota cheia na gravação. Todo acesso do jogo passa por
 * aqui; sem armazenamento, a escolha vale só nesta visita (RV-B B3).
 */

/** Onde ler o armazenamento (os testes trocam por um que lança). */
export type FonteArmazenamento = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const doNavegador: FonteArmazenamento = () => localStorage;

/** O `sessionStorage` (vale só nesta aba, sobrevive à recarga); `null` se o navegador o recusa. */
export function armazenamentoDaAba(): Storage | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/**
 * AC21: no mundo de ensaio do MAPA DE TESTES nada é gravado nem apagado (o
 * save e as preferências do jogador ficam como estavam); a leitura continua.
 * Ligado já na carga do módulo pelo `?ensaio=1`, antes de qualquer gravação.
 */
const gravacaoBloqueada = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ensaio') === '1';

/** AC21: as escolhas do jogador que o ensaio deixou de lado (chave → o que ele tinha), para o resultado. */
export const ESCOLHAS_IGNORADAS: Record<string, string | null> = {};

/**
 * AC21: uma escolha visual do jogador (HUD, caminho, destaque): no ensaio vale
 * o padrão (`null`), e o valor dele fica em `ESCOLHAS_IGNORADAS`.
 */
export function lerEscolhaDoJogador(chave: string, fonte: FonteArmazenamento = doNavegador): string | null {
  const v = lerPreferencia(chave, fonte);
  if (!gravacaoBloqueada) return v;
  ESCOLHAS_IGNORADAS[chave] = v;
  return null;
}

export function lerPreferencia(chave: string, fonte: FonteArmazenamento = doNavegador): string | null {
  try {
    return fonte().getItem(chave);
  } catch {
    return null;
  }
}

/** Grava; devolve `false` se o armazenamento recusou (a escolha fica só nesta visita). */
export function gravarPreferencia(chave: string, valor: string, fonte: FonteArmazenamento = doNavegador): boolean {
  if (gravacaoBloqueada) return true;
  try {
    fonte().setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}

export function apagarPreferencia(chave: string, fonte: FonteArmazenamento = doNavegador): void {
  if (gravacaoBloqueada) return;
  try {
    fonte().removeItem(chave);
  } catch {
    /* sem armazenamento */
  }
}
