import { gravarPreferencia, lerPreferencia } from './armazenamento';

/**
 * Painel de opções (⚙): categorias recolhíveis, toque fora fecha e altura
 * presa à tela visível. As categorias são `<details class="grupo">` do
 * `index.html`; quais estão abertas fica em `localStorage` (padrão: todas
 * fechadas). O fundo `#configFundo` cobre o jogo enquanto o painel está
 * aberto: o toque fora fecha o painel e morre ali — não chega ao canvas nem à
 * barra de giro, então não manda o lobo andar nem mexe a câmera.
 */
export const CHAVE_GRUPOS_ABERTOS = 'galapago-opcoes-abertas';

/** Lê a lista guardada; ids desconhecidos ou texto estragado são ignorados. */
export function gruposAbertosGuardados(texto: string | null, validos: readonly string[]): string[] {
  if (!texto) return [];
  let lista: unknown;
  try {
    lista = JSON.parse(texto);
  } catch {
    return [];
  }
  if (!Array.isArray(lista)) return [];
  return validos.filter((id) => lista.includes(id));
}

/** O fundo some sozinho se o fim do toque nunca chegar (não pode travar o jogo). */
const FUNDO_MAX_MS = 1500;
/** Depois do dedo sair, espera o `click` sintético; sem ele, some nesse prazo. */
const FUNDO_DEPOIS_MS = 250;

export class PainelOpcoes {
  private readonly grupos: HTMLDetailsElement[];
  private fundoTimer = 0;

  constructor(
    private readonly painel: HTMLElement,
    private readonly fundo: HTMLElement | null,
    abrirBtn: HTMLElement,
    fecharBtn: HTMLElement | null,
  ) {
    this.grupos = Array.from(painel.querySelectorAll<HTMLDetailsElement>('details.grupo'));
    const ids = this.grupos.map((g) => g.id);
    const abertos = gruposAbertosGuardados(lerPreferencia(CHAVE_GRUPOS_ABERTOS), ids);
    for (const g of this.grupos) {
      g.open = abertos.includes(g.id);
      g.addEventListener('toggle', () => this.guardarGrupos());
    }

    abrirBtn.addEventListener('click', () => (this.aberto ? this.fechar() : this.abrir()));
    fecharBtn?.addEventListener('click', () => this.fechar());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.aberto) this.fechar();
    });

    if (this.fundo) {
      const fundo = this.fundo;
      fundo.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          fundo.setPointerCapture(e.pointerId);
        } catch {
          /* sem captura: o fundo segue até o fim do toque do mesmo jeito */
        }
        // Fecha já no toque; o fundo fica até o dedo sair, para o resto do
        // gesto (arrasto, soltar) também não chegar ao jogo.
        this.fechar(true);
      });
      // O dedo saiu: o `click` sintético do toque ainda vem logo depois e
      // também precisa morrer no fundo, então ele some no `click` (ou, num
      // arrasto que não gera `click`, pouco depois).
      const soltar = (e: Event): void => {
        e.preventDefault();
        e.stopPropagation();
        if (this.aberto) return;
        window.clearTimeout(this.fundoTimer);
        this.fundoTimer = window.setTimeout(() => {
          if (!this.aberto) this.esconderFundo();
        }, FUNDO_DEPOIS_MS);
      };
      for (const tipo of ['pointerup', 'pointercancel']) fundo.addEventListener(tipo, soltar);
      fundo.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.aberto) this.esconderFundo();
      });
      for (const tipo of ['pointermove', 'contextmenu', 'wheel']) {
        fundo.addEventListener(tipo, (e) => {
          e.preventDefault();
          e.stopPropagation();
        }, { passive: false });
      }
    }

    const medir = (): void => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      if (h > 0) document.documentElement.style.setProperty('--altura-tela', `${Math.round(h)}px`);
    };
    medir();
    window.addEventListener('resize', medir);
    window.visualViewport?.addEventListener('resize', medir);
  }

  get aberto(): boolean {
    return this.painel.classList.contains('on');
  }

  abrir(): void {
    window.clearTimeout(this.fundoTimer);
    if (this.fundo) this.fundo.hidden = false;
    this.painel.classList.add('on');
  }

  /** `manterFundo`: o toque que fechou ainda está na tela. */
  fechar(manterFundo = false): void {
    this.painel.classList.remove('on');
    if (!manterFundo) {
      this.esconderFundo();
      return;
    }
    window.clearTimeout(this.fundoTimer);
    this.fundoTimer = window.setTimeout(() => {
      if (!this.aberto) this.esconderFundo();
    }, FUNDO_MAX_MS);
  }

  private esconderFundo(): void {
    window.clearTimeout(this.fundoTimer);
    if (this.fundo) this.fundo.hidden = true;
  }

  private guardarGrupos(): void {
    const abertos = this.grupos.filter((g) => g.open).map((g) => g.id);
    gravarPreferencia(CHAVE_GRUPOS_ABERTOS, JSON.stringify(abertos));
  }
}
