/**
 * MEDIÇÃO DO STREAMING NO QUADRO REAL (2026-12-03, etapa 0 da revisão do mapa).
 *
 * O `ms` de cada shift é só a CPU do `atualizarJanela` (2–5 ms no aparelho). O
 * que o operador sente acontece FORA dele: o primeiro desenho depois da troca
 * sobe a janela inteira para a GPU, e a montagem escondida divide o quadro com
 * o jogo antes da borda. Este medidor amarra os intervalos de quadro REAIS ao
 * registro de cada shift:
 *
 * - `preparo`: quadros enquanto a janela seguinte estava sendo preparada
 *   (desde a troca anterior até esta);
 * - `pos`: os `QUADROS_POS_TROCA` quadros logo depois da troca (o desenho do
 *   quadro do shift cai no intervalo do quadro seguinte).
 *
 * Cada faixa guarda quantos quadros, o maior intervalo e quantos passaram de
 * `LIMIAR_ENGASGO_MS` (um quadro perdido a 60 Hz). Pura: quem chama passa o
 * intervalo, como na `MetricaQuadros`; o quadro da volta do segundo plano não
 * entra (`ignorarProximo`).
 */

/** Quadros medidos depois de cada troca (~0,5 s a 60 Hz). */
export const QUADROS_POS_TROCA = 30;
/** Intervalo acima disto conta como engasgo (perdeu ao menos um quadro a 60 Hz). */
export const LIMIAR_ENGASGO_MS = 25;

export interface FaixaQuadros {
  quadros: number;
  max_ms: number;
  /** Quadros acima de `LIMIAR_ENGASGO_MS`. */
  engasgos: number;
}

function faixaVazia(): FaixaQuadros {
  return { quadros: 0, max_ms: 0, engasgos: 0 };
}

function somar(f: FaixaQuadros, intervaloMs: number): void {
  f.quadros++;
  f.max_ms = Math.max(f.max_ms, Number(intervaloMs.toFixed(1)));
  if (intervaloMs > LIMIAR_ENGASGO_MS) f.engasgos++;
}

export class MedidorStreaming {
  private preparo = faixaVazia();
  /** Faixa pós-troca em andamento (é o MESMO objeto pendurado no registro). */
  private pos: FaixaQuadros | null = null;
  private ignorar = false;

  /** O próximo intervalo não entra (volta do segundo plano). */
  ignorarProximo(): void {
    this.ignorar = true;
  }

  /**
   * Um quadro. `preparando`: a janela seguinte está em preparo neste quadro
   * (pedido, dados ou cena). Intervalo inválido é descartado.
   */
  quadro(intervaloMs: number, preparando: boolean): void {
    if (this.ignorar) {
      this.ignorar = false;
      return;
    }
    if (!Number.isFinite(intervaloMs) || intervaloMs < 0) return;
    if (this.pos) {
      somar(this.pos, intervaloMs);
      if (this.pos.quadros >= QUADROS_POS_TROCA) this.pos = null;
    } else if (preparando) {
      somar(this.preparo, intervaloMs);
    }
  }

  /**
   * Uma troca efetiva: pendura no `registro` o resumo do preparo desde a troca
   * anterior e uma faixa `pos` que os próximos quadros vão enchendo.
   */
  troca(registro: Record<string, unknown>): void {
    registro.preparo = this.preparo;
    this.preparo = faixaVazia();
    this.pos = faixaVazia();
    registro.pos = this.pos;
  }
}
