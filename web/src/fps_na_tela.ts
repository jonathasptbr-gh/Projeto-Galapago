/**
 * FPS NA TELA (⚙ › IMAGEM E DESEMPENHO): o FPS real no canto superior esquerdo, opção do jogador, desligada
 * por padrão. Recebe o valor que o laço já mede (`Hud.setFps`) e só escreve no DOM quando o número muda.
 */
export const CHAVE_FPS_NA_TELA = 'galapago-fps-na-tela';

type Visor = Pick<HTMLElement, 'hidden' | 'textContent'>;
type Botao = Pick<HTMLElement, 'textContent' | 'classList' | 'addEventListener'>;

export class FpsNaTela {
  private ligado: boolean;
  /** O último FPS medido, já arredondado; `null` antes da primeira medida. */
  private fps: number | null = null;

  constructor(
    private readonly visor: Visor,
    private readonly botao: Botao,
    guardado: string | null,
    gravar: (valor: string) => void,
  ) {
    this.ligado = guardado === '1';
    botao.addEventListener('click', () => {
      this.ligado = !this.ligado;
      gravar(this.ligado ? '1' : '0');
      this.pintar();
    });
    this.pintar();
  }

  get ligada(): boolean {
    return this.ligado;
  }

  medir(v: number): void {
    const n = Math.round(v);
    if (n === this.fps) return;
    this.fps = n;
    if (this.ligado) this.escrever();
  }

  private escrever(): void {
    if (this.fps === null) return;
    this.visor.textContent = `${this.fps} FPS`;
    this.visor.hidden = false;
  }

  private pintar(): void {
    this.botao.textContent = `FPS NA TELA: ${this.ligado ? 'ON' : 'OFF'}`;
    this.botao.classList.toggle('on', this.ligado);
    if (this.ligado) this.escrever();
    else this.visor.hidden = true;
  }
}
