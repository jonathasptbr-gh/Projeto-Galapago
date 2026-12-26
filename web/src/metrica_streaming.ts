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
 *   (desde a troca anterior até esta), mesmo os que também caem no `pos`;
 * - `pos`: os `QUADROS_POS_TROCA` quadros logo depois da troca (o desenho do
 *   quadro do shift cai no intervalo do quadro seguinte). `max_em` diz em qual
 *   deles (1 = o primeiro) caiu o maior: 1–2 é a subida para a GPU; mais
 *   adiante é o preparo da janela seguinte, que costuma começar logo depois.
 *
 * Cada faixa guarda quantos quadros, o maior intervalo e quantos passaram de
 * `perdidoMs` do ritmo (um quadro perdido). Pura: quem chama passa o
 * intervalo, como na `MetricaQuadros`; o quadro da volta do segundo plano não
 * entra (`ignorarProximo`).
 */

import { RITMOS, type Ritmo } from './sim/ritmo_quadros';

/** Quadros medidos depois de cada troca (~0,5 s a 60 Hz). */
export const QUADROS_POS_TROCA = 30;

export interface FaixaQuadros {
  quadros: number;
  max_ms: number;
  /** Em qual quadro da faixa (1 = o primeiro) caiu o maior intervalo. */
  max_em: number;
  /** Quadros perdidos (`perdidoMs` do ritmo). */
  engasgos: number;
}

function faixaVazia(): FaixaQuadros {
  return { quadros: 0, max_ms: 0, max_em: 0, engasgos: 0 };
}

function somar(f: FaixaQuadros, intervaloMs: number, perdidoMs: number): void {
  f.quadros++;
  // Só o candidato a maior é arredondado (o texto do `toFixed` não nasce a cada quadro).
  if (intervaloMs > f.max_ms) {
    const ms = Number(intervaloMs.toFixed(1));
    if (ms > f.max_ms) {
      f.max_ms = ms;
      f.max_em = f.quadros;
    }
  }
  if (intervaloMs > perdidoMs) f.engasgos++;
}

export class MedidorStreaming {
  /** O do LIMITE DE QUADROS em uso. */
  ritmo: Ritmo = RITMOS[60];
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
      somar(this.pos, intervaloMs, this.ritmo.perdidoMs);
      if (this.pos.quadros >= QUADROS_POS_TROCA) this.pos = null;
    }
    if (preparando) somar(this.preparo, intervaloMs, this.ritmo.perdidoMs);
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
