/**
 * LIMITE DE QUADROS (60 ou 30). Em 60 o jogo roda em todo quadro da tela, sem conta nenhuma. Em 30 o laço só
 * trabalha de tantos em tantos quadros da tela, sempre o mesmo número, para o intervalo ser firme.
 *
 * A conta parte do último quadro que rodou, não de uma grade de 33,3 ms: numa tela de 59,94 Hz a grade escorrega
 * e de tempos em tempos solta um quadro a 16 ms.
 */
export type LimiteQuadros = 60 | 30;

/** O que cada ritmo chama de quadro perdido, engasgo e tela segura. */
export interface Ritmo {
  readonly fps: LimiteQuadros;
  /** Intervalo (ms) acima do qual um quadro se perdeu; em 30, abaixo dos 50 ms de uma tela de 60 Hz e acima dos 40 da de 100. */
  readonly perdidoMs: number;
  /** Onde o jogo já anda devagar, só é engasgo o que passa de tantas vezes a mediana. */
  readonly foraDoRitmo: number;
  /** Intervalo (ms) do quadro que entra na lista dos lentos do registro. */
  readonly lentoMs: number;
  /** 95% dos quadros até aqui (ms): a tela segurou o ritmo. */
  readonly seguraMs: number;
  /** Não segurou, e a média ficou abaixo de tantos FPS: caiu. */
  readonly caiuFps: number;
}
/** Até tantas vezes o intervalo certo o ritmo de 30 está firme: o tremor dos carimbos passa, um quadro da tela a mais não. */
const FIRME = 1.08;
export const RITMOS: Readonly<Record<LimiteQuadros, Ritmo>> = {
  60: { fps: 60, perdidoMs: 25, foraDoRitmo: 1.6, lentoMs: 34, seguraMs: 1.05 * (1000 / 60), caiuFps: 57 },
  30: { fps: 30, perdidoMs: 45, foraDoRitmo: 1.35, lentoMs: 45, seguraMs: FIRME * (1000 / 30), caiuFps: 28.5 },
};

const PERIODO_MS = 1000 / 30;
/** A tela mais lenta que se supõe: com o jogo pesado todo intervalo é múltiplo do dela, e o menor visto engana. */
const TELA_LENTA_MS = 1000 / 60;
/** Intervalos da tela guardados, e com quantos já se acredita neles. */
const GUARDA = 32, BASTAM = 8;
/** Intervalo maior que isto (ms) é parada, não quadro da tela. */
const PARADA_MS = 100;

/** Quantos quadros da tela cabem no período, sem passar de 30 por segundo; a folga absorve o erro da medida. */
const quadrosDaTela = (telaMs: number): number => Math.ceil(PERIODO_MS / telaMs - 0.2);

/** Diz, a cada quadro da tela, se o jogo roda nele. */
export class RitmoDeQuadros {
  private readonly vistos = new Float64Array(GUARDA);
  private readonly ordem = new Float64Array(GUARDA);
  private n = 0;
  private anterior = Number.NaN;
  private ultimo = -Infinity;
  private menorTela = Infinity;
  /** O menor intervalo (ms) entre dois quadros do jogo: pouco mais de meio quadro da tela antes do certo. */
  private espera = this.esperaPara(TELA_LENTA_MS);

  /** O ritmo de 30 nesta tela, sempre em dia: na de 100 Hz o certo são 40 ms, e na de 120 Hz 41,7 já é um quadro perdido. */
  readonly ritmo30: { -readonly [K in keyof Ritmo]: Ritmo[K] } = { ...RITMOS[30] };

  /** A maior taxa vista na tela (Hz); `null` antes de medir. */
  get telaHz(): number | null {
    return this.menorTela < Infinity ? Math.round(1000 / this.menorTela) : null;
  }

  /** `agora`: o carimbo do `requestAnimationFrame`; `limita`: vale o limite de 30 neste quadro. */
  libera(agora: number, limita: boolean): boolean {
    if (!limita) {
      this.anterior = this.ultimo = agora;
      return true;
    }
    const passou = agora - this.anterior;
    this.anterior = agora;
    if (passou > 0 && passou <= PARADA_MS) this.vistos[this.n++ % GUARDA] = passou;
    const desde = agora - this.ultimo;
    if (desde >= 0 && desde < this.espera) return false;
    this.ultimo = agora;
    this.medirTela();
    return true;
  }

  private esperaPara(telaMs: number): number {
    return (quadrosDaTela(telaMs) - 0.4) * telaMs;
  }

  /** O quadro da tela pelos intervalos mais curtos: a média deles tira o tremor dos carimbos. */
  private medirTela(): void {
    const n = Math.min(this.n, GUARDA);
    if (n < BASTAM) return;
    const v = this.ordem.subarray(0, n);
    v.set(this.vistos.subarray(0, n));
    v.sort();
    const curto = v[n >> 2];
    let soma = 0, k = 0;
    for (const ms of v) {
      // Até 1,6: o dobro é um quadro perdido, e um corte mais baixo tiraria os longos do tremor.
      if (ms < 0.6 * curto || ms > 1.6 * curto) continue;
      soma += ms;
      k++;
    }
    const tela = soma / k;
    this.menorTela = Math.min(this.menorTela, tela);
    const suposta = Math.min(tela, TELA_LENTA_MS);
    this.espera = this.esperaPara(suposta);
    this.ritmo30.seguraMs = FIRME * Math.max(1000 / 30, quadrosDaTela(suposta) * suposta);
  }
}

/** O trabalho (ms) até onde o dobro continua. Acima do de `CABE_OUTRA_MS`: senão o quadro que ela aceitou desligaria o dobro no seguinte. */
const SEGUE_NO_DOBRO_MS = 31.5;
/** O trabalho (ms) de um quadro de 33,3 com outra volta dentro: o dobro do que cabe em 60. */
const CABE_OUTRA_MS = 30.5;
/**
 * Em 30, pelo quadro anterior. Com um orçamento só (`antes` 1), dobra se ele caberia em 60: se não, em 60 o jogo já
 * cairia a 30 com esse mesmo orçamento, e dobrar custaria o ritmo. Já dobrado, segue enquanto couber.
 */
export const vezesDoOrcamento = (intervaloMs: number, trabalhoMs: number, antes: number): number =>
  (intervaloMs <= RITMOS[30].perdidoMs && trabalhoMs <= (antes > 1 ? SEGUE_NO_DOBRO_MS : 1000 / 60) ? 2 : 1);

/**
 * O trabalho aos poucos (montar o mundo, ler o chão em volta) no quadro em curso. Em 30 há metade dos quadros: com o
 * dobro por quadro, o mundo não chega mais tarde que em 60 quadros por segundo.
 */
export const ORCAMENTO = {
  /** Quantas vezes vale o orçamento de um quadro de 60: 1 ou 2. */
  vezes: 1,
  /** O trabalho (ms) do quadro anterior, o dele sem as voltas, e o que as voltas deste já levaram. */
  anteriorMs: 0,
  restoMs: 0,
  voltasMs: 0,

  abrir(limitado: boolean, intervaloMs: number): void {
    this.vezes = limitado ? vezesDoOrcamento(intervaloMs, this.anteriorMs, this.vezes) : 1;
    this.voltasMs = 0;
  },

  fechar(trabalhoMs: number): void {
    this.anteriorMs = trabalhoMs;
    this.restoMs = Math.max(0, trabalhoMs - this.voltasMs);
  },

  /** Uma volta de quem roda ao menos um pedaço por quadro, por maior que ele seja: dobrar o orçamento não a dobra. Devolve os ms dela. */
  volta(agora: () => number, volta: () => void): number {
    const t = agora();
    volta();
    const ms = agora() - t;
    this.voltasMs += ms;
    return ms;
  },

  /** Em 30, outra volta igual à que levou `custou` ms, se ainda cabe: o quadro anterior não avisa do pedaço pesado que chega neste. */
  outra(agora: () => number, volta: () => void, custou: number): void {
    if (this.vezes > 1 && this.restoMs + this.voltasMs + custou <= CABE_OUTRA_MS) this.volta(agora, volta);
  },
};
