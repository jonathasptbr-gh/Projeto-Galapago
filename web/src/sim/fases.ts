/**
 * FASES E RELATÓRIO NOTURNO (E5 do esqueleto, 2026-12-16). Regra pura, sem
 * DOM nem relógio; números no bloco `fases` de `dados/necessidades.json`.
 *
 * - **Fases:** a vida começa como bola de pelo e cresce: bola de pelo →
 *   filhote → adulto. A idade corre em dias de jogo no tempo do E1 (real ×
 *   RELÓGIO DE TESTE), então o relógio de teste acelera as fases também. Cada
 *   fase dá o tamanho do lobo e três números: velocidade, pulo e resistência
 *   ao frio (a resistência divide a queda do CALOR do E3).
 * - **Relatório noturno:** ao anoitecer (a luz do sol desce abaixo de
 *   `luz_anoitecer` depois de ter subido acima de `luz_dia`), uma vez por
 *   noite, três opções de locomoção: velocidade, pulo ou frio.
 * - **Favorece, não garante:** a escolha tem `chance` de dar `ganho` (somado
 *   ao traço: +10 % do número da fase); senão não pega e nada muda. Os ganhos
 *   somam ao longo da vida e multiplicam o número da fase.
 * - **A morte zera:** idade, fase e escolhas voltam ao começo.
 */

export type Traco = 'velocidade' | 'pulo' | 'frio';
export const TRACOS: readonly Traco[] = ['velocidade', 'pulo', 'frio'];

export interface DefsFase {
  nome: string;
  /** Idade (dias de jogo) em que a fase acaba; `null` na última. */
  ate_dias: number | null;
  /** Multiplicador do tamanho do lobo. */
  escala: number;
  velocidade: number;
  pulo: number;
  /** Resistência ao frio: divide a queda do calor (0,7 = cai 1/0,7 mais rápido). */
  frio: number;
}

export interface DefsFases {
  fases: DefsFase[];
  /** Luz abaixo disto, depois do dia, é o anoitecer (abre o relatório). */
  luz_anoitecer: number;
  /** Luz acima disto é dia (rearma o relatório da próxima noite). */
  luz_dia: number;
  /** Chance de a escolha pegar. */
  chance: number;
  /** O que soma ao traço quando pega. */
  ganho: number;
}

export interface Escolha {
  traco: Traco;
  pegou: boolean;
}

export class CicloDeVida {
  /** Idade em dias de jogo. */
  idadeDias = 0;
  /** Ganho somado de cada traço (0 = nenhuma escolha pegou). */
  ganhos: Record<Traco, number> = { velocidade: 0, pulo: 0, frio: 0 };
  /** O relatório está aberto, esperando a escolha. */
  relatorioAberto = false;
  /** Escolhas desta vida, em ordem. */
  escolhas: Escolha[] = [];
  /** Viu o dia desde o último relatório (só então o anoitecer abre outro). */
  private viuDia = false;

  constructor(
    private readonly defs: DefsFases,
    /** Segundos reais de um dia de jogo a 1×. */
    private readonly sPorDia: number,
  ) {}

  /** Índice da fase na idade atual. */
  indiceFase(): number {
    const f = this.defs.fases;
    for (let i = 0; i < f.length; i++) {
      const ate = f[i].ate_dias;
      if (ate === null || this.idadeDias < ate) return i;
    }
    return f.length - 1;
  }

  fase(): DefsFase {
    return this.defs.fases[this.indiceFase()];
  }

  /**
   * Avança `dt` segundos (reais × relógio de teste) e lê a luz do sol.
   * Devolve o que mudou: a fase (o tamanho) e/ou o relatório que abriu.
   */
  passo(dt: number, luzSolar: number): { mudouFase: boolean; abriuRelatorio: boolean } {
    const antes = this.indiceFase();
    if (dt > 0 && !this.relatorioAberto) this.idadeDias += dt / this.sPorDia;
    if (luzSolar >= this.defs.luz_dia) this.viuDia = true;
    let abriu = false;
    if (this.viuDia && !this.relatorioAberto && luzSolar < this.defs.luz_anoitecer) {
      this.viuDia = false;
      this.relatorioAberto = abriu = true;
    }
    return { mudouFase: this.indiceFase() !== antes, abriuRelatorio: abriu };
  }

  /**
   * A escolha da noite. `sorteio` em [0, 1): abaixo de `chance`, pega.
   * Fora do relatório não faz nada (uma escolha por noite).
   */
  escolher(traco: Traco, sorteio: number): Escolha | null {
    if (!this.relatorioAberto) return null;
    this.relatorioAberto = false;
    const pegou = sorteio < this.defs.chance;
    if (pegou) this.ganhos[traco] += this.defs.ganho;
    const e = { traco, pegou };
    this.escolhas.push(e);
    return e;
  }

  /** O número que vale agora: o da fase × (1 + ganhos). */
  fator(traco: Traco): number {
    return this.fase()[traco] * (1 + this.ganhos[traco]);
  }

  /** A morte: idade, fase e escolhas voltam ao começo. */
  zerar(): void {
    this.idadeDias = 0;
    this.ganhos = { velocidade: 0, pulo: 0, frio: 0 };
    this.escolhas = [];
    this.relatorioAberto = false;
    this.viuDia = false;
  }
}

/**
 * O que o corpo recebe: desligada, tudo 1 (o jogo de antes, o lobo no
 * tamanho normal e sem relatório).
 */
export function fatoresDoCiclo(ligada: boolean, c: CicloDeVida): { escala: number; velocidade: number; pulo: number; frio: number } {
  if (!ligada) return { escala: 1, velocidade: 1, pulo: 1, frio: 1 };
  return { escala: c.fase().escala, velocidade: c.fator('velocidade'), pulo: c.fator('pulo'), frio: c.fator('frio') };
}

/** Rótulo curto do traço no painel e no aviso. */
export function nomeDoTraco(t: Traco): string {
  return t === 'velocidade' ? 'VELOCIDADE' : t === 'pulo' ? 'PULO' : 'RESISTÊNCIA AO FRIO';
}
