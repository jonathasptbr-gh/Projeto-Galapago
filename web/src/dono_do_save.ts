import { gravarPreferencia, lerPreferencia } from './armazenamento';

/**
 * O DONO DO SAVE: com o jogo em duas abas, só grava (vida e crateras) a
 * última em que se jogou. Entrar no mundo toma a posse, antes de ler o save;
 * a aba que a perdeu para de gravar e recarrega quando volta à frente, com o
 * que a outra gravou.
 */
const CHAVE_DONO = 'galapago-save-dono';

/** O armazenamento do dono (os testes trocam). */
export interface GuardaDono {
  ler(): string | null;
  gravar(id: string): boolean;
}

const doAparelho: GuardaDono = {
  ler: () => lerPreferencia(CHAVE_DONO),
  gravar: (id) => gravarPreferencia(CHAVE_DONO, id),
};

export interface DonoDoSave {
  /** Toma a posse. */
  assumir(): void;
  /** Outra aba tomou a posse depois desta? */
  perdeu(): boolean;
}

export function criarDonoDoSave(id: string, guarda: GuardaDono = doAparelho): DonoDoSave {
  let assumiu = false;
  return {
    assumir() {
      // Sem armazenamento não há posse a perder: a aba segue como única.
      assumiu = guarda.gravar(id) && guarda.ler() === id;
    },
    perdeu() {
      if (!assumiu) return false;
      const dono = guarda.ler();
      return dono !== null && dono !== id;
    },
  };
}

/** Espera a página aparecer (já à vista, segue na hora). */
export async function esperarAVista(): Promise<void> {
  while (document.visibilityState !== 'visible') {
    await new Promise<void>((r) => document.addEventListener('visibilitychange', () => r(), { once: true }));
  }
}

/** Quem perdeu a posse recarrega ao voltar à frente (e no toque ou na tecla, com as duas à vista em tela dividida). */
export function recarregarAoVoltar(dono: DonoDoSave, recarregar: () => void): void {
  let indo = false;
  const conferir = (): void => {
    if (indo || document.visibilityState !== 'visible' || !dono.perdeu()) return;
    indo = true;
    recarregar();
  };
  document.addEventListener('visibilitychange', conferir);
  for (const evento of ['focus', 'pageshow', 'pointerdown', 'keydown'] as const) window.addEventListener(evento, conferir, true);
}
