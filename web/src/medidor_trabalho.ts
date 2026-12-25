/**
 * TRABALHO POR QUADRO (2026-12-12) — o número que o teto de 60 fps esconde.
 *
 * O navegador entrega um quadro por atualização da tela (`requestAnimationFrame`
 * preso ao vsync): num aparelho que folga, o fps fica em 60 e não mostra se uma
 * otimização ajudou. Este medidor soma o tempo que o quadro de fato TRABALHA
 * (do início do `loop` ao fim do `render`) e dá o "fps potencial":
 * `1000 / ms médio` — quantos quadros caberiam por segundo sem o teto. A vazão
 * de verdade, com a GPU, é a do FPS REAL SEM LIMITE (`vazao_motor.ts`).
 *
 * Registra sempre (custa um `performance.now()` por quadro); o HUD mostra o
 * potencial embaixo do fps real. Com `sincronizarGpu` (`&gpu=1` ou o botão
 * ESPERAR GPU, só com o painel de debug aberto), o `loop` espera a GPU acabar
 * antes de parar o relógio (leitura de 1 pixel), então o número inclui o
 * desenho. Essa espera custa: use só para comparar versões, não para jogar.
 */
export class MedidorTrabalho {
  private somaMs = 0;
  private quadros = 0;
  private maiorMs = 0;
  private _mediaMs: number | null = null;
  private _maximoMs: number | null = null;

  /** Soma um quadro de `ms` de trabalho. */
  registrar(ms: number): void {
    this.somaMs += ms;
    this.quadros++;
    if (ms > this.maiorMs) this.maiorMs = ms;
  }

  /** Fecha a janela (a mesma do fps): guarda média e máximo e zera a soma. */
  fechar(): void {
    if (this.quadros === 0) return;
    this._mediaMs = this.somaMs / this.quadros;
    this._maximoMs = this.maiorMs;
    this.somaMs = 0;
    this.quadros = 0;
    this.maiorMs = 0;
  }

  /** ms médio de trabalho por quadro na última janela (null: nenhuma fechada). */
  get mediaMs(): number | null {
    return this._mediaMs;
  }

  /** Maior trabalho de um quadro na última janela. */
  get maximoMs(): number | null {
    return this._maximoMs;
  }

  /** Quadros por segundo que caberiam sem o teto da tela. */
  get fpsPotencial(): number | null {
    return this._mediaMs && this._mediaMs > 0 ? 1000 / this._mediaMs : null;
  }
}
