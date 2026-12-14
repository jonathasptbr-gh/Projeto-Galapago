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

export function lerPreferencia(chave: string, fonte: FonteArmazenamento = doNavegador): string | null {
  try {
    return fonte().getItem(chave);
  } catch {
    return null;
  }
}

/** Grava; devolve `false` se o armazenamento recusou (a escolha fica só nesta visita). */
export function gravarPreferencia(chave: string, valor: string, fonte: FonteArmazenamento = doNavegador): boolean {
  try {
    fonte().setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}

export function apagarPreferencia(chave: string, fonte: FonteArmazenamento = doNavegador): void {
  try {
    fonte().removeItem(chave);
  } catch {
    /* sem armazenamento */
  }
}
