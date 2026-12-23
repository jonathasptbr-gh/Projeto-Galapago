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
  let pode = instalado() && typeof orientacao?.lock === 'function' && document.fullscreenEnabled;
  let emPe = pode && lerPreferencia(CHAVE) === '1';
  let pedindo = false;
  let travada = false;

  const pintar = (): void => {
    if (!botao) return;
    botao.textContent = emPe ? 'TELA: EM PÉ' : 'TELA: GIRA COM O CELULAR';
    botao.classList.toggle('on', emPe);
    botao.disabled = !pode;
    if (dica) dica.textContent = pode ? 'Para girar, o giro automático do celular precisa estar ligado.' : 'Aqui, quem gira a tela é o aparelho.';
  };

  /** Tela cheia e trava; só dentro de um toque. `any` também solta o app instalado antes de o manifesto girar. */
  const travar = async (como: 'any' | 'portrait'): Promise<void> => {
    if (pedindo) return;
    pedindo = true;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await orientacao!.lock!(como);
      travada = true;
    } catch (e) {
      // Fora de hora (o toque venceu), o próximo toque tenta de novo.
      if (e instanceof DOMException && e.name === 'NotSupportedError') desistir();
    }
    pedindo = false;
    // O jogador trocou de ideia enquanto o Android respondia.
    if (pode && travada && emPe !== (como === 'portrait')) void travar(emPe ? 'portrait' : 'any');
  };

  /** Este aparelho não trava (o app no computador): a tela cheia que não serviu sai, e a opção também. */
  const desistir = (): void => {
    pode = emPe = false;
    apagarPreferencia(CHAVE);
    pintar();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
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
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) travada = false; // sair da tela cheia solta a trava
  });
  window.addEventListener('pointerup', (e) => {
    if (pode && emPe && !travada && e.target !== botao) void travar('portrait');
  }, true);
}
