/** O ÍCONE do que segurar faz agora: por cima do alvo, com um anel que enche enquanto se segura. Não recebe toque: o dedo é do jogo. */
import type { Fazer } from './sim/interagir';
import type { Vec2 } from './sim/vec';

const DESENHO: Record<Fazer, string> = {
  // duas frutinhas no galho
  comer: '<circle cx="8" cy="16" r="4"/><circle cx="17" cy="14.5" r="4"/><path d="M8 12c.5-4 3-7 7-8M17 10.500c0-3-.7-5-2-6.500M15 4c-2.500-1.500-5-1-6.500.5"/>',
};

export class IconeView {
  private no: HTMLElement | null = null;
  private oque: Fazer | null = null;
  private cheio = -1;

  mostrar(oque: Fazer, { x, y }: Vec2, quanto: number): void {
    const no = (this.no ??= this.criar());
    if (this.oque !== oque) {
      this.oque = oque;
      no.dataset.oque = oque;
      no.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${DESENHO[oque]}</svg>`;
      no.hidden = false;
    }
    no.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const cheio = Math.round(quanto * 50) * 2;
    if (cheio !== this.cheio) no.style.setProperty('--cheio', `${(this.cheio = cheio)}%`);
  }

  esconder(): void {
    if (!this.oque || !this.no) return;
    this.oque = null;
    this.no.hidden = true;
  }

  private criar(): HTMLElement {
    const no = document.createElement('div');
    no.id = 'icone';
    no.hidden = true;
    (document.getElementById('hud') ?? document.body).append(no);
    return no;
  }
}
