/**
 * MÉTRICA DE QUADROS — o FPS e os tempos de quadro REAIS (2026-12-02).
 *
 * O laço do `main` grampeia o `dt` da simulação em 0,1 s (um engasgo não pode
 * virar um salto de física). Até aqui o FPS era medido com esse `dt`
 * grampeado: um engasgo de 1 s contava só 0,1 s e o número saía alto — o HUD,
 * o painel e o relatório escondiam justamente o que deviam mostrar. Esta
 * métrica recebe o intervalo BRUTO de cada quadro, em ms, antes do grampo.
 *
 * Pura: sem DOM, sem `three`, sem relógio próprio — quem chama passa o
 * intervalo (no jogo, `now - last` do `requestAnimationFrame`).
 *
 * Duas janelas:
 * - CURTA, de `JANELA_FPS_MS` (0,4 s de tempo REAL, a mesma cadência do FPS de
 *   antes): quadros ÷ tempo da janela fechada mais recente → `fps`;
 * - ROLANTE, os últimos `JANELA_ROLANTE_MS` (10 s) de quadros, com teto de
 *   `MAX_AMOSTRAS` (1200 = 10 s a 120 Hz; acima disso a janela encurta em
 *   tempo, nunca cresce em memória) → p95, p99 e máximo do intervalo. 10 s
 *   seguram um engasgo no relatório por tempo de o operador copiar, e 1200
 *   amostras ordenam em bem menos de 1 ms a cada 0,4 s.
 *
 * Percentil por "posto mais próximo" (nearest-rank): ordena crescente e pega o
 * elemento de posto ⌈p/100 · n⌉ (1-based). Sempre é um intervalo que de fato
 * aconteceu — nada de interpolação inventando um quadro que não houve.
 */

/** Janela curta do FPS: 0,4 s de tempo real. */
export const JANELA_FPS_MS = 400;
/** Janela rolante dos percentis e do máximo: 10 s de tempo real. */
export const JANELA_ROLANTE_MS = 10_000;
/** Teto de amostras da janela rolante (10 s a 120 Hz). */
export const MAX_AMOSTRAS = 1200;

/** O que o painel e o relatório leem de uma vez (uma ordenação só). */
export interface ResumoQuadros {
  /** FPS real da última janela curta fechada; `null` antes da primeira. */
  fps: number | null;
  /** Percentil 95 do intervalo de quadro (ms) na janela rolante; 0 sem amostras. */
  p95: number;
  /** Percentil 99 do intervalo de quadro (ms) na janela rolante; 0 sem amostras. */
  p99: number;
  /** Maior intervalo de quadro (ms) na janela rolante; 0 sem amostras. */
  maximo: number;
  /** Quantos quadros estão na janela rolante. */
  quadros: number;
}

/** Percentil `p` (0–100) por posto mais próximo de uma lista JÁ ORDENADA. */
export function percentilOrdenado(ordenados: ArrayLike<number>, p: number): number {
  const n = ordenados.length;
  if (n === 0) return 0;
  const posto = Math.ceil((Math.max(0, Math.min(100, p)) / 100) * n);
  return ordenados[Math.max(0, Math.min(n - 1, posto - 1))];
}

export class MetricaQuadros {
  private readonly buffer = new Float64Array(MAX_AMOSTRAS);
  /** Índice da amostra mais antiga no anel. */
  private inicio = 0;
  private quantidade = 0;
  /** Soma (ms) das amostras da janela rolante. */
  private soma = 0;
  /** Janela curta em andamento. */
  private accMs = 0;
  private accQuadros = 0;
  private _fps: number | null = null;
  private _duracaoJanelaMs: number | null = null;
  private ignorar = false;

  /** FPS real da última janela curta fechada (`null` antes da primeira). */
  get fps(): number | null {
    return this._fps;
  }

  /** Tempo REAL da última janela fechada, incluindo a sobra além dos 400 ms. */
  get duracaoJanelaMs(): number | null {
    return this._duracaoJanelaMs;
  }

  /** Quantos quadros estão na janela rolante. */
  get quadros(): number {
    return this.quantidade;
  }

  /** O próximo intervalo não entra (primeiro quadro, volta de aba oculta). */
  ignorarProximo(): void {
    this.ignorar = true;
  }

  /** Esquece tudo: janela rolante, janela curta, FPS/duração e o "ignorar". */
  reiniciar(): void {
    this.inicio = 0;
    this.quantidade = 0;
    this.soma = 0;
    this.accMs = 0;
    this.accQuadros = 0;
    this._fps = null;
    this._duracaoJanelaMs = null;
    this.ignorar = false;
  }

  /**
   * Um quadro: `intervaloMs` é o tempo REAL desde o quadro anterior, sem
   * grampo. Devolve `true` quando a janela curta fechou (FPS/duração mudaram).
   * Intervalo negativo ou não finito é descartado.
   */
  registrar(intervaloMs: number): boolean {
    if (this.ignorar) {
      this.ignorar = false;
      return false;
    }
    if (!Number.isFinite(intervaloMs) || intervaloMs < 0) return false;

    // Janela rolante: entra a nova, sai a mais antiga enquanto o resto ainda
    // cobre a janela inteira (ou o anel estiver cheio).
    if (this.quantidade === MAX_AMOSTRAS) this.soltarMaisAntiga();
    this.buffer[(this.inicio + this.quantidade) % MAX_AMOSTRAS] = intervaloMs;
    this.quantidade++;
    this.soma += intervaloMs;
    while (this.quantidade > 1 && this.soma - this.buffer[this.inicio] >= JANELA_ROLANTE_MS) {
      this.soltarMaisAntiga();
    }

    // Janela curta: FPS e duração pertencem aos mesmos intervalos reais.
    this.accMs += intervaloMs;
    this.accQuadros++;
    if (this.accMs < JANELA_FPS_MS) return false;
    this._fps = (this.accQuadros * 1000) / this.accMs;
    this._duracaoJanelaMs = this.accMs;
    this.accMs = 0;
    this.accQuadros = 0;
    return true;
  }

  private soltarMaisAntiga(): void {
    this.soma -= this.buffer[this.inicio];
    this.inicio = (this.inicio + 1) % MAX_AMOSTRAS;
    this.quantidade--;
    if (this.quantidade === 0) this.soma = 0;
  }

  /** As amostras da janela rolante, ordenadas (cópia). */
  private ordenadas(): Float64Array {
    const copia = new Float64Array(this.quantidade);
    for (let i = 0; i < this.quantidade; i++) {
      copia[i] = this.buffer[(this.inicio + i) % MAX_AMOSTRAS];
    }
    return copia.sort();
  }

  /** Percentil `p` (0–100) do intervalo de quadro, em ms, na janela rolante. */
  percentil(p: number): number {
    return percentilOrdenado(this.ordenadas(), p);
  }

  /** Maior intervalo de quadro (ms) na janela rolante. */
  get maximo(): number {
    let maior = 0;
    for (let i = 0; i < this.quantidade; i++) {
      maior = Math.max(maior, this.buffer[(this.inicio + i) % MAX_AMOSTRAS]);
    }
    return maior;
  }

  /** FPS, p95, p99 e máximo de uma vez (uma ordenação só). */
  resumo(): ResumoQuadros {
    const ordenadas = this.ordenadas();
    return {
      fps: this._fps,
      p95: percentilOrdenado(ordenadas, 95),
      p99: percentilOrdenado(ordenadas, 99),
      maximo: ordenadas.length ? ordenadas[ordenadas.length - 1] : 0,
      quadros: ordenadas.length,
    };
  }
}
