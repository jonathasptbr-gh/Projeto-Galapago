/**
 * LIMITE DE QUADROS (60 ou 30): o laço só trabalha de tantos em tantos quadros da tela, sempre o mesmo número, para o
 * intervalo ser firme. Em 30, o menor que não passa de 30 por segundo; em 60, o maior que não cai abaixo de 60: numa
 * tela de 60 ou 90 Hz o jogo roda em todos, e numa de 120 ou 144, em um a cada dois.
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

/** Os quadros (ms) das telas que se reconhecem, da mais lenta à mais rápida; antes de medir, e fora delas, vale a de 60 Hz. */
const TELAS_MS = [60, 72, 75, 80, 90, 96, 100, 110, 120, 144, 160, 165, 175, 180, 200, 240, 360].map((hz) => 1000 / hz);
const TELA_LENTA_MS = TELAS_MS[0];
/** Intervalos da tela guardados, e com quantos já se acredita neles. */
const GUARDA = 32, BASTAM = 12;
/** Quanto do quadro da tela (em média) o tremor pode tirar um intervalo do múltiplo dele; um intervalo qualquer sobra 0,25. */
const SOBRA = 0.18;
/** Quantos intervalos de um só quadro a janela precisa mostrar para a tela ser aquela: 12,5 ms são três quadros de 240 Hz, mas a tela é de 80. */
const VISTOS = 3;
/** Intervalo maior que isto (ms) é parada, não quadro da tela. */
const PARADA_MS = 100;

/** De quantos em quantos quadros da tela o jogo roda em 30, sem passar de 30 por segundo, e em 60, sem cair abaixo de 60. */
const quadrosEm30 = (telaMs: number): number => Math.ceil(1000 / 30 / telaMs - 0.1);
const quadrosEm60 = (telaMs: number): number => Math.floor(1000 / 60 / telaMs + 0.05);
/** O menor intervalo (ms) entre dois quadros do jogo: perto de meio quadro da tela antes do certo. */
const espera30De = (telaMs: number): number => (quadrosEm30(telaMs) - 0.4) * telaMs;
const espera60De = (telaMs: number): number => (quadrosEm60(telaMs) > 1 ? (quadrosEm60(telaMs) - 0.5) * telaMs : 0);
type RitmoVivo = { -readonly [K in keyof Ritmo]: Ritmo[K] };

/** Diz, a cada quadro da tela, se o jogo roda nele. */
export class RitmoDeQuadros {
  private readonly vistos = new Float64Array(GUARDA);
  private n = 0;
  private anterior = Number.NaN;
  private ultimo = -Infinity;
  /** O quadro da tela (ms); `null` antes de medir, e numa taxa que não se reconhece. */
  private tela: number | null = null;
  /** A que a última medida mostrou, e em que intervalo ela apareceu. */
  private parecia: number | null = null;
  private desde = 0;
  private espera30 = espera30De(TELA_LENTA_MS);
  private espera60 = 0;

  /** O ritmo de 30 nesta tela, sempre em dia: na de 100 Hz o certo são 40 ms, e na de 120 Hz 41,7 já é um quadro perdido. */
  readonly ritmo30: RitmoVivo = { ...RITMOS[30] };
  /** O de 60: numa tela rápida, um quadro dela a mais já é um quadro perdido (25 ms a 120 Hz). */
  readonly ritmo60: RitmoVivo = { ...RITMOS[60] };

  /** A taxa da tela (Hz), a mais rápida que os intervalos deixam supor; `null` antes de medir. */
  get telaHz(): number | null {
    return this.tela && Math.round(1000 / this.tela);
  }

  /** `agora`: o carimbo do `requestAnimationFrame`; `limite`: o que vale neste quadro (`null`: nenhum). */
  libera(agora: number, limite: LimiteQuadros | null): boolean {
    if (limite === null) {
      this.anterior = this.ultimo = agora;
      return true;
    }
    const passou = agora - this.anterior;
    this.anterior = agora;
    if (passou > 0 && passou <= PARADA_MS) this.vistos[this.n++ % GUARDA] = passou;
    const desde = agora - this.ultimo;
    if (desde >= 0 && desde < (limite === 30 ? this.espera30 : this.espera60)) return false;
    this.ultimo = agora;
    this.medirTela();
    return true;
  }

  /** Todo intervalo é um número inteiro de quadros da tela de `telaMs`, fora o tremor, e ao menos `vistos` deles são de um só? */
  private cabe(telaMs: number, vistos = 0): boolean {
    return this.desvio(telaMs, vistos) < 0.03;
  }

  /** De quanto (fração) a média dos intervalos foge da tela de `telaMs`; `Infinity` se eles não são múltiplos dela. */
  private desvio(telaMs: number, vistos: number): number {
    const n = Math.min(this.n, GUARDA);
    let soma = 0, quadros = 0, sobra = 0, sos = 0;
    for (let i = 0; i < n; i++) {
      const ms = this.vistos[i], k = Math.max(1, Math.round(ms / telaMs));
      soma += ms;
      quadros += k;
      if (k === 1) sos++;
      sobra += Math.abs(ms - k * telaMs);
    }
    // Na soma de seguidos o tremor se cancela: ela separa taxas vizinhas.
    return sos >= vistos && sobra < SOBRA * n * telaMs ? Math.abs(soma / quadros / telaMs - 1) : Infinity;
  }

  /**
   * A tela é a mais lenta que explica os intervalos. Com o jogo pesado uma de 120 Hz parece de 60: a que já se conhece
   * vale enquanto os explicar, mas a espera nunca pula um quadro da que parece ser, porque ela pode ter mudado.
   */
  private medirTela(): void {
    if (this.n < BASTAM) return;
    const i = TELAS_MS.findIndex((ms) => this.cabe(ms, VISTOS)), vizinha = TELAS_MS[i + 1];
    let parece = i < 0 ? null : TELAS_MS[i];
    // 160 e 165 Hz, e 175 e 180, cabem quase nos mesmos intervalos: fica a mais próxima deles.
    if (parece !== null && vizinha > 0.95 * parece && this.desvio(vizinha, VISTOS) < this.desvio(parece, VISTOS)) parece = vizinha;
    if (parece !== this.parecia) this.desde = this.n;
    this.parecia = parece;
    // Na troca de taxa a janela mistura as duas: só vale a que se repete por uma janela inteira.
    if (this.tela !== null && this.n - this.desde < GUARDA) return;
    if (this.tela === null || !this.cabe(this.tela)) this.tela = parece;
    this.ajustar(this.tela ?? TELA_LENTA_MS, parece ?? this.tela ?? TELA_LENTA_MS);
  }

  private ajustar(tela: number, parece: number): void {
    const n30 = quadrosEm30(tela), n60 = quadrosEm60(tela), rapida = tela < TELA_LENTA_MS;
    this.espera30 = Math.min(espera30De(tela), espera30De(parece));
    this.espera60 = Math.min(espera60De(tela), parece > tela ? Math.max(espera60De(parece), 0.7 * parece) : Infinity);
    this.ritmo30.seguraMs = FIRME * Math.max(1000 / 30, n30 * tela);
    this.ritmo60.perdidoMs = rapida ? (n60 + 0.5) * tela : RITMOS[60].perdidoMs;
    this.ritmo60.foraDoRitmo = rapida ? 1 + 0.6 / n60 : RITMOS[60].foraDoRitmo;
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
