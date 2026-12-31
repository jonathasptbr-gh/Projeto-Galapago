import type { Alvo } from './alvos';
import { TRACO_JA_ANDADO, type Corpo, type Marcha } from './corpo';
import { INTERAGIR, type Fazer } from './interagir';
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
  /** A habilidade FOGO ligada: sem ela, não há tiro. */
  comFogo: boolean;
}

/** O que quem pede pode perguntar ao corpo. */
export type FatosDoCorpo = Readonly<Pick<Corpo, 'pos' | 'emRota' | 'dirigindo' | 'correndo' | 'destinoDoTraco' | 'rotaCfg'>>;

export interface Comandos {
  corpo(): FatosDoCorpo | null;

  /**
   * Anda na direção (plano do mundo), sem rota; o comprimento, até 1, é quanto do trote. ~0 solta. Na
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

  /** Corre, andando; parada, recusa. */
  correr(): string;
  /** Para de correr, com o embalo do fim. */
  pararDeCorrer(): string;
  /** A corrida e a habilidade em curso acabam na hora, sem embalo nem efeito. */
  interromper(): void;
  /** Segurar parada, sem nada ao alcance. Hoje só abre a cratera, com ela ligada; andando, recusa. */
  abaixar(): string;
  /** Ela para, vira para o `alvo` (px) e começa. Diz que acabou no evento `fez:<o quê>`. */
  interagir(oque: Fazer, alvo: Vec2 | null): string;
  /** Larga no meio o que começou. */
  desistir(): void;
  /** O bote. */
  pular(): string;
  /** O tiro, no ponto; sem a habilidade FOGO, recusa. */
  atirar(destino: Vec2): string;
}

const SEM_CORPO = 'recusado: sem corpo';

/** Ela tem para onde correr: um caminho ou uma direção. */
export function temRumo(corpo: Pick<FatosDoCorpo, 'emRota' | 'dirigindo'>): boolean {
  return corpo.emRota() || corpo.dirigindo();
}

/** Os comandos de um corpo. `quem` devolve `null` enquanto ele não nasceu, e aí todo pedido é recusado. */
export function criarComandos(quem: () => Comandado | null): Comandos {
  const pedir = (acao: string, mais: { pontos?: Vec2[]; destino?: Vec2 } = {}): string => {
    const q = quem();
    return q ? q.corpo.comandar({ acao, ...mais }, q.mundo, q.alvos) : SEM_CORPO;
  };
  /** No corpo, correr e abaixar são um comando só (`segurar`), que ele resolve pelo rumo. */
  const segurar = (comRumo: boolean, recusa: string): string => {
    const q = quem();
    if (!q) return SEM_CORPO;
    return temRumo(q.corpo) === comRumo ? pedir('segurar') : recusa;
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

    correr: () => segurar(true, 'recusado: parada'),
    pararDeCorrer: () => pedir('soltar_segurar'),
    interromper: () => void quem()?.corpo.cancelarSegurar(),
    abaixar: () => segurar(false, 'recusado: andando'),
    interagir: (oque, alvo) => quem()?.corpo.interagir(oque, alvo, INTERAGIR.fazer[oque].dura_s) ?? SEM_CORPO,
    desistir: () => void quem()?.corpo.desistir(),
    pular: () => pedir('pular'),
    atirar(destino) {
      const q = quem();
      return q && !q.comFogo ? 'recusado: sem fogo' : pedir('tiro', { destino });
    },
  };
}
