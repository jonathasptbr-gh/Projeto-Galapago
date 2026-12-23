/**
 * A TELA GIRA COM O CELULAR (R43). O manifesto deixa o app instalado girar; EM PÉ o trava no jogo. O Android só aceita
 * a trava com a página em tela cheia, e a tela cheia só nasce de um toque: por isso ela entra no primeiro toque depois
 * de abrir (ou de o jogador sair dela). No navegador e no iPhone a trava não existe para o jogo, e o botão fica apagado.
 */
import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';

const CHAVE = 'galapago-tela-em-pe';

type Orientacao = ScreenOrientation & { lock?: (o: 'any' | 'portrait') => Promise<void> };

/** O jogo aberto como app instalado (e não numa aba). */
function instalado(): boolean {
  return ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
}

export function ligarTelaGira(botao: HTMLButtonElement | null, dica: HTMLElement | null): void {
  const orientacao = screen.orientation as Orientacao | undefined;
  const pode = instalado() && typeof orientacao?.lock === 'function' && document.fullscreenEnabled;
  let emPe = pode && lerPreferencia(CHAVE) === '1';
  let pedindo = false;

  const pintar = (): void => {
    if (!botao) return;
    botao.textContent = emPe ? 'TELA: EM PÉ' : 'TELA: GIRA COM O CELULAR';
    botao.classList.toggle('on', emPe);
    botao.disabled = !pode;
    if (dica) dica.textContent = pode ? 'Para girar, o giro automático do celular precisa estar ligado.' : 'No navegador, quem gira a tela é o celular.';
  };

  /** Tela cheia e trava; só dentro de um toque. `any` também solta o app instalado antes de o manifesto girar. */
  const travar = async (como: 'any' | 'portrait'): Promise<void> => {
    if (pedindo) return;
    pedindo = true;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await orientacao!.lock!(como);
    } catch {
      /* o aparelho recusou: a tela segue como estava */
    }
    pedindo = false;
    // O jogador trocou de ideia enquanto o Android respondia.
    if (emPe !== (como === 'portrait')) void travar(emPe ? 'portrait' : 'any');
  };

  pintar();
  if (!pode) return;
  botao?.addEventListener('click', () => {
    emPe = !emPe;
    if (emPe) gravarPreferencia(CHAVE, '1');
    else apagarPreferencia(CHAVE);
    pintar();
    void travar(emPe ? 'portrait' : 'any');
  });
  window.addEventListener('pointerup', (e) => {
    if (emPe && !document.fullscreenElement && e.target !== botao) void travar('portrait');
  }, true);
}
