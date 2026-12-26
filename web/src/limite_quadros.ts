import { RITMOS, type LimiteQuadros, type Ritmo } from './sim/ritmo_quadros';

/** LIMITE DE QUADROS (⚙ › IMAGEM E DESEMPENHO): 60, o padrão, ou 30. O ritmo em si é de `sim/ritmo_quadros`. */
export const CHAVE_LIMITE_QUADROS = 'galapago-limite-quadros';

type Botao = Pick<HTMLElement, 'textContent' | 'addEventListener'>;

export class LimiteDeQuadros {
  private fps: LimiteQuadros;

  constructor(private readonly botao: Botao, guardado: string | null, gravar: (valor: string) => void, aoTrocar: () => void) {
    this.fps = guardado === '30' ? 30 : 60;
    botao.addEventListener('click', () => {
      this.fps = this.fps === 60 ? 30 : 60;
      gravar(String(this.fps));
      this.pintar();
      aoTrocar();
    });
    this.pintar();
  }

  get ritmo(): Ritmo {
    return RITMOS[this.fps];
  }

  /** O FPS REAL SEM LIMITE roda inteiro em 60, e a escolha guardada fica. */
  ignorar(): void {
    this.fps = 60;
    this.pintar();
  }

  private pintar(): void {
    this.botao.textContent = `LIMITE DE QUADROS: ${this.fps}`;
  }
}
