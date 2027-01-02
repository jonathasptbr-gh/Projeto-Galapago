import type { Alvo } from './alvos';
import { TRACO_JA_ANDADO, type Corpo, type Marcha } from './corpo';
import { FAZER, type AlvoDeFazer, type Fazer } from './interagir';
import type { Mundo } from './mundo';
import type { Vec2 } from './vec';

/**
 * COMANDOS — o que o jogador pede ao corpo, sem dizer com que dedo ou tecla
 * (docs/guias/criatura.md#comandos). O caminho (`sim/caminho`), o teclado
 * (`sim/teclado`) e quem mais mandar nela pedem por aqui, e só por aqui: a
 * mesma ação dá o mesmo resultado, venha de onde vier.
 *
 * As respostas são as do corpo: "ok", "ok: <detalhe>" ou "recusado: <motivo>".
 */

/** Quem obedece, e onde. A janela troca o mundo e os alvos: lê-se a cada pedido. */
export interface Comandado {
  corpo: Corpo;
  mundo: Mundo;
  alvos: readonly Alvo[];
  /** Um ponto da janela (px) em metros de mundo; sem ela, o golpe não sabe o que o dedo apontou. */
  naCena?(p: Vec2): { x: number; z: number };
  /** O elemento dela; sem ele, não há o que ligar. */
  elemento?: { alternar(): void };
}

/** O que quem pede pode perguntar ao corpo. */
export type FatosDoCorpo = Readonly<Pick<Corpo, 'pos' | 'olhar' | 'emRota' | 'dirigindo' | 'correndo' | 'destinoDoTraco' | 'quaseNoFim' | 'tiroSolto' | 'tiroNoToque' | 'carregando' | 'miraDe' | 'mira'>>;

export interface Comandos {
  corpo(): FatosDoCorpo | null;

  /**
   * Anda na direção (plano do mundo), sem caminho na tela; o comprimento, até 1, é quanto do trote. ~0 solta. Na
   * marcha livre a velocidade segue o pedido e ela para na hora. Devolve se ela está sendo dirigida.
   */
  dirigir(dir: Vec2, marcha: Marcha): boolean;
  /** Segue um caminho dado de uma vez. */
  seguir(pontos: Vec2[]): string;
  /** O caminho ao vivo: a lista só cresce até o próximo `inicio`. */
  tracar(pontos: Vec2[], inicio: boolean): string;
  /** O caminho ao vivo acabou de ser desenhado; com menos de 2 pontos, só larga. */
  concluirTraco(pontos: Vec2[], inicio: boolean): void;
  /** O caminho deixa de valer, também o que se desenha, e ela para onde está. */
  desfazerCaminho(): void;

  /** Corre, andando; parada ou quase no fim do caminho, recusa. */
  correr(): string;
  /** Para de correr, com o embalo do fim. */
  pararDeCorrer(): string;
  /** A corrida acaba na hora, sem embalo. */
  interromper(): void;
  /** Ela larga o que fazia, vira para o `alvo` (px), chega a ele e começa. Diz que acabou no evento `fez:<o quê>`. */
  interagir(oque: Fazer, alvo: AlvoDeFazer | null): string;
  /** Ela chega com a boca ao `alvo` (px), ou há algo no caminho? */
  alcanca(oque: Fazer, alvo: Pick<AlvoDeFazer, 'x' | 'y' | 'noAlto'>): boolean;
  /** Larga no meio o que começou. */
  desistir(): void;
  /** O bote. */
  pular(): string;
  /** O golpe do corpo, no que está no `ponto` (px) ou no mais perto à frente dela; com algo na boca, ela o solta. */
  golpear(ponto: Vec2 | null): string;
  /** Liga ou desliga o elemento dela. */
  alternarElemento(): string;
  /** O tiro, no ponto. */
  atirar(destino: Vec2): string;
  /** O marcador do tiro vai ao ponto (px), até onde ele alcança, e a carga espera o `dispararNaMira`. */
  mirar(ponto: Vec2): string;
  /** O tiro sai já, para o marcador. */
  dispararNaMira(): string;
  /** A mira acaba sem tiro. */
  largarMira(): void;
  /** O toque depois do tiro: ele acaba onde está, ou onde caiu, numa cratera. */
  segundoToque(): string;
}

const SEM_CORPO = 'recusado: sem corpo';

/** Ela tem para onde correr: uma direção, ou um caminho que não está no fim. */
export function temRumo(corpo: Pick<FatosDoCorpo, 'emRota' | 'dirigindo' | 'quaseNoFim'>): boolean {
  return corpo.dirigindo() || (corpo.emRota() && !corpo.quaseNoFim());
}

/** Os comandos de um corpo. `quem` devolve `null` enquanto ele não nasceu, e aí todo pedido é recusado. */
export function criarComandos(quem: () => Comandado | null): Comandos {
  const pedir = (acao: string, mais: { pontos?: Vec2[]; destino?: Vec2 } = {}): string => {
    const q = quem();
    return q ? q.corpo.comandar({ acao, ...mais }, q.mundo, q.alvos) : SEM_CORPO;
  };
  return {
    corpo: () => quem()?.corpo ?? null,

    dirigir(dir, marcha) {
      const q = quem();
      q?.corpo.dirigir(dir, marcha);
      return q?.corpo.dirigindo() ?? false;
    },
    seguir: (pontos) => pedir('mover', { pontos }),
    tracar(pontos, inicio) {
      const q = quem();
      return q ? q.corpo.tracar(pontos, q.mundo, inicio, q.alvos) : SEM_CORPO;
    },
    concluirTraco(pontos, inicio) {
      const q = quem();
      if (!q) return;
      const feito = pontos.length < 2 || q.corpo.tracar(pontos, q.mundo, inicio, q.alvos) === TRACO_JA_ANDADO;
      q.corpo.dedoNoTraco = false;
      // O dedo parado que sai do fim do traço que ela já andou não manda nada: a ida sozinha segue.
      if (!feito) q.corpo.finalizarRota(q.alvos);
    },
    desfazerCaminho: () => void quem()?.corpo.cancelarRota(),

    correr: () => pedir('segurar'),
    pararDeCorrer: () => pedir('soltar_segurar'),
    interromper: () => void quem()?.corpo.cancelarSegurar(),
    interagir(oque, alvo) {
      const corpo = quem()?.corpo;
      return corpo?.interagir(oque, alvo, FAZER[corpo.animal][oque]) ?? SEM_CORPO;
    },
    alcanca(oque, alvo) {
      const q = quem();
      return !!q && q.corpo.levaABoca(alvo, FAZER[q.corpo.animal][oque], q.mundo);
    },
    desistir: () => void quem()?.corpo.desistir(),
    pular: () => pedir('pular'),
    golpear(ponto) {
      const q = quem();
      return q ? q.corpo.golpear((ponto && q.naCena?.(ponto)) ?? null) : SEM_CORPO;
    },
    alternarElemento() {
      const elemento = quem()?.elemento;
      elemento?.alternar();
      return elemento ? 'ok' : 'recusado: sem elemento';
    },
    atirar: (destino) => pedir('tiro', { destino }),
    mirar: (ponto) => quem()?.corpo.mirar(ponto) ?? SEM_CORPO,
    dispararNaMira: () => quem()?.corpo.dispararNaMira() ?? SEM_CORPO,
    largarMira: () => void quem()?.corpo.largarMira(),
    segundoToque: () => pedir('segundo_toque'),
  };
}
