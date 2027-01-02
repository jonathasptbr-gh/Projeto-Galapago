/**
 * COORDENADOR DO STREAMING COM FILA POR CHUNK (L4, 2026-12-15).
 *
 * Preparar UMA janela-alvo por vez deixava o Worker ocioso 20–51% no celular
 * (o pedido seguinte só saía depois da troca), e mudar o alvo jogava o preparo
 * fora inteiro — a troca caía no caminho síncrono (3–4,5 s de tela travada).
 * Aqui:
 *
 * 1. O que o Worker devolve e o que a cena monta fica guardado POR CHUNK; mudar
 *    o alvo não joga fora dado de chunk nem chunk montado.
 * 2. Um pedido de janela em voo por vez (1 Worker); quando a resposta chega, o
 *    próximo pedido sai na hora, sem esperar a troca. A previsão cobre a
 *    próxima janela (W1) e a seguinte (W2) pela trajetória (`preverSequencia`).
 * 3. A prioridade é o tempo até a tela: o retângulo que a câmera vê no chão
 *    (`deps.pegada`) andando com o corpo.
 * 4. A troca precisa dos dados da janela (Mundo, Superfície, Água, extras,
 *    máscara da grama) e dos chunks que a câmera vê ou vai ver logo; o resto
 *    termina depois, pela fila.
 * 5. Último recurso: um chunk que já aparece na tela e não está montado é
 *    terminado no quadro (um por quadro); o da folga em volta dela sobe no
 *    orçamento, com os dados do Worker ou, se eles não chegaram, com a grama
 *    plantada aqui em pedaços (B115). O caminho síncrono da janela inteira
 *    fica para quando nem os dados da janela pendente existem.
 * 6. Troca fatiada: copas/fogo, URL e o log grande vão para os quadros
 *    seguintes.
 *
 * Os tipos, limiares e funções puras que o streaming usa moram em
 * `streaming_comum`; o `main` cria o coordenador por `novoCoordenador`.
 */

import type { Agua } from './sim/agua';
import { ALTURA_JANELA, CHUNKS_JANELA, LARGURA_JANELA, TAMANHO_CHUNK, chaveChunk } from './sim/mapa/campo';
import { direcaoMaisProxima, preverSequencia } from './sim/mapa/gerenciador';
import type { MapaGerado } from './sim/mapa/janela';
import type { DadosJanelaPreparados } from './sim/mapa/preparo';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import type { Mundo } from './sim/mundo';
import type { Superficie } from './sim/superficie';
import { chunksAlcancados, selosAlcancamChunk, type EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { EstaticoJanela } from './sim/mapa/estatico_janela';
import type { ChunkMapa } from './sim/mapa/chunk';
import { ORCAMENTO } from './sim/ritmo_quadros';
import type { DadosDoChunk, FonteChunk } from './sim/mapa/dados_chunk';
import type { PicoPasso } from './passo_chunks';
import type { DadosChunks } from './prefetch_worker';
import {
  LIMIAR_TAREFA_MS,
  MARGEM_SHIFT,
  PREFETCH_DISCORDANCIA_QUADROS,
  PREFETCH_DISTANCIA,
  PREFETCH_FOLGA,
  PREFETCH_ORCAMENTO_MS,
  PREFETCH_VIGIA_MS,
  PREFETCH_VIGIA_FOLGA_MS,
  PREFETCH_VIGIA_QUADROS,
  PX_CELULA,
  direcaoPeloMovimento,
  naBordaDaMundo,
  type CenaStreaming,
  type ConteudoPreparavel,
  type CoordenadorStreaming,
  type DepsCoordenador,
  type EtapaStreaming,
  type FasePrefetch,
  type JanelaEmPreparo,
  type PortaPreparo,
  type RespostaPreparo,
  type ResumoPrefetch,
} from './streaming_comum';

/** Chunks por pedido de janela ao Worker (contíguos: a grama planta no retângulo que os envolve). */
export const LOTE_CHUNKS = 3;
/** Células além da pegada da câmera que a troca exige montadas. */
export const MARGEM_NECESSARIA = 8;
/**
 * Velocidade nominal (células por quadro, ~sprint a 60 Hz) para ORDENAR chunks
 * que a pegada não cruza andando: distância ÷ velocidade + penalidade.
 */
export const VEL_NOMINAL = 0.15;
/** DS37: quadros entre uma troca e a seguinte, com a tela dentro da janela: x e z que cruzam a margem quase juntos não somam as duas num instante só. */
export const QUADROS_ENTRE_TROCAS = 8;
/** Células entre a tela e a borda da janela para a troca poder esperar: mais do que a corrida anda nesses quadros. */
export const FOLGA_ENTRE_TROCAS = 3;
/** Penalidade (quadros) do chunk que a pegada não cruza na trajetória atual. */
export const PENALIDADE_FORA = 600;
/**
 * Quadros seguidos sem o corpo andar antes de contar como PARADO. A 120 Hz
 * (ou com jitter a 60 Hz, ou planejando o gesto) há quadros sem passo de
 * física: `corpo − corpoAnterior` dá zero num quadro só, e W2 sumia e W1
 * virava a direção mais próxima — as janelas preparadas iam embora. Até lá
 * vale a velocidade do último quadro COM movimento.
 */
export const QUADROS_PARADO = 10;
/** Janelas em preparo guardadas (W1, W2 e uma que deixou de ser alvo há pouco). */
export const MAX_JANELAS = 3;
/**
 * Anel (chunks) em volta da janela atual onde os dados de chunk do Worker
 * ficam guardados e os chunks ficam protegidos do despejo: a coluna da frente
 * de W2 está a 2 chunks da janela atual.
 */
export const ANEL_GUARDA = 2;
/**
 * AC18: quanto o corpo espera na borda da `Mundo` pela janela pendente (dados
 * do Worker, a fase `dados` e os trabalhos da janela no orçamento do quadro)
 * antes do último recurso de antes (completar a janela, ou montá-la inteira,
 * num quadro só).
 *
 * RV1 (2026-12-18): 4000 → 2000. Passado o teto sem os dados, o síncrono
 * ainda custa ~1,8 s: o pior caso é teto + 1,8 s (era 5,8 s, pior que os
 * 2,1 s do registro da 0.1.169). O número vem do preparo do socorro (só os
 * dados da janela, `prepararJanela` sem chunks, em Node): a 1ª janela de um
 * Worker novo 600–720 ms (frio), as seguintes 72–213 ms. Com o celular
 * ~2–3× mais lento que o Node do contêiner, o socorro frio cabe em ~1,5–2 s e
 * o quente sobra; abaixo de 2 s o socorro frio perderia a corrida e o animal
 * pagaria a espera E o síncrono.
 */
export const ESPERA_BORDA_MS = 2000;
/**
 * DO1: o SALTO (o corpo posto fora da `Mundo`: os botões de TELEPORTE). Com um
 * Worker vivo a troca espera a janela inteira (os dados e os chunks que a
 * câmera vê) até este teto, com o jogo parado atrás da tela de espera, em vez
 * de calcular tudo na thread principal (~2 s parado e um chunk de 100–300 ms
 * por quadro, no celular). Passado o teto, o caminho da borda.
 */
export const ESPERA_SALTO_MS = 12000;
/** DO1: o orçamento da montagem por quadro no salto, na espera da borda e no plantio de um chunk da pegada (o dobro do de sempre). */
export const ORCAMENTO_SALTO_MS = 10;
/**
 * DO1: quanto o chunk que a câmera alcança, sem os dados e na fila de refeitos de uma cratera, espera o refeito antes de ser
 * calculado no quadro. Só vale na folga da pegada: o que já aparece na tela (`tela`) não espera, para não abrir buraco no chão.
 */
export const ESPERA_CHUNK_MS = 2500;
/**
 * B115: com um pedido há mais que isto no Worker (os de sempre levam de 70 a 700 ms), ele está atrasado: a grama do que a câmera
 * alcança logo (`MARGEM_PLANTIO`) começa a se plantar aqui, com o que sobra do quadro, e com o orçamento do salto a partir da
 * `MARGEM_NECESSARIA`, antes de chegar à folga da pegada.
 * Continua atrasado até responder a um pedido dentro do prazo.
 */
export const WORKER_ATRASADO_MS = 1000;
/** B115: células além da pegada em que o plantio adiantado começa: uma coluna inteira de chunks, um por vez, leva mais que a corrida pela `MARGEM_NECESSARIA`. */
export const MARGEM_PLANTIO = 16;
/** AC18: dados de janela guardados sem a janela (o alvo mudou com o pedido em voo). */
export const MAX_ORFAS = 3;

/** Retângulo no chão em células de MUNDO (`x1`, `z1` exclusivos). */
export interface Caixa {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** O conteúdo de janela da cena que a fila usa (`ConteudoJanela` cumpre). */
export interface ConteudoFila extends ConteudoPreparavel {
  /** Os trabalhos DA JANELA (máscara da grama, mata) feitos. */
  readonly janelaPronta: boolean;
  /** Roda o próximo trabalho da janela; devolve `janelaPronta`. */
  passoJanela(): boolean;
}

/** As operações por chunk da cena (`CenaJanela` cumpre). */
export interface CenaFila<C extends ConteudoFila> extends CenaStreaming<C> {
  /** A vegetação da janela atual (fonte dos chunks do último recurso). */
  readonly vegetacao: VegetacaoMapa;
  garantirChunk(cx: number, cz: number, fonte: FonteChunk, dados?: DadosDoChunk): boolean;
  chunkMontado(cx: number, cz: number): boolean;
  chunkTemDados(cx: number, cz: number): boolean;
  passoChunks(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>, obrigatorio?: boolean): number;
  /** B115: planta aqui, até o orçamento, a grama do chunk sem os dados do Worker; `true`: feita, e `passoChunks` já o monta. */
  plantarAntes(cx: number, cz: number, fonte: FonteChunk, orcamentoMs: number): boolean;
  /** B115: plantar o chunk agora faria aqui, por segundos, o que um Worker ainda vai mandar? Fora da tela, ele espera. */
  plantioEspera(cx: number, cz: number): boolean;
  montarChunkJa(cx: number, cz: number, fonte: FonteChunk): void;
  /** Lote 8: o job mais lento da última chamada de montagem (sem ele, o registro não atribui). */
  readonly picoPasso?: PicoPasso;
  guardarMapa(chunks: readonly ChunkMapa[]): void;
  protegerChunks(chaves: ReadonlySet<string>): void;
  /** O chunk está na fila de refeitos de uma cratera (a fila não o monta nem pede). */
  refeitoPendente(cx: number, cz: number): boolean;
  /** Um selo novo alcança o chunk sem jobs com dados do Worker: os dados voltam a faltar. */
  soltarDadosVelhos(cx: number, cz: number): boolean;
}

export interface DepsFila<C extends ConteudoFila> extends DepsCoordenador<C> {
  cena: CenaFila<C>;
  /**
   * O retângulo (células de MUNDO) que a câmera vê no chão, já ampliado pelo
   * `main`. Sem ele: prioridade pela distância ao corpo, troca com os 25
   * chunks montados e sem último recurso (o comportamento de antes).
   */
  pegada?(): Caixa | null;
  /** DO1: o que a câmera mostra mesmo, sem a folga da pegada nem o sol (depois de `pegada`). */
  tela?(): Caixa | null;
  /** R47: a janela desta origem lê o plano de uma montanha que outro Worker ainda faz: pedi-la agora, ou fazê-la no quadro, refaria o plano ali, em segundos. */
  falta?(origem: readonly [number, number]): boolean;
}

const chaveOrigem = (o: readonly [number, number]): string => `${o[0]},${o[1]}`;

/** Os 25 chunks da janela de canto `(ox, oz)`, em ordem z, x. */
export function chunksDeOrigem(ox: number, oz: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const cx0 = Math.floor(ox / TAMANHO_CHUNK);
  const cz0 = Math.floor(oz / TAMANHO_CHUNK);
  for (let z = 0; z < CHUNKS_JANELA; z++) for (let x = 0; x < CHUNKS_JANELA; x++) out.push([cx0 + x, cz0 + z]);
  return out;
}

/**
 * Quando o retângulo `r`, andando com `(vx, vz)` por unidade de tempo, começa a
 * cruzar a caixa `(bx0, bz0)–(bx1, bz1)` (teste de lajes). 0 se já cruza;
 * `Infinity` se nunca. A caixa vai em números: roda por chunk e por quadro sem
 * alocar.
 */
export function tempoAteRetanguloEm(bx0: number, bz0: number, bx1: number, bz1: number, r: Caixa, vx: number, vz: number): number {
  let entra = 0;
  let sai = Infinity;
  // r0 + v·t < b1 e r1 + v·t > b0, eixo a eixo.
  if (Math.abs(vx) < 1e-9) {
    if (!(r.x0 < bx1 && r.x1 > bx0)) return Infinity;
  } else {
    const t1 = (bx1 - r.x0) / vx;
    const t2 = (bx0 - r.x1) / vx;
    entra = Math.max(entra, Math.min(t1, t2));
    sai = Math.min(sai, Math.max(t1, t2));
  }
  if (Math.abs(vz) < 1e-9) {
    if (!(r.z0 < bz1 && r.z1 > bz0)) return Infinity;
  } else {
    const t1 = (bz1 - r.z0) / vz;
    const t2 = (bz0 - r.z1) / vz;
    entra = Math.max(entra, Math.min(t1, t2));
    sai = Math.min(sai, Math.max(t1, t2));
  }
  return entra < sai ? entra : Infinity;
}

/** Distância Chebyshev da caixa do chunk `(cx, cz)` à caixa `a` (sem alocar). */
function distanciaDoChunk(cx: number, cz: number, ax0: number, az0: number, ax1: number, az1: number): number {
  const bx0 = cx * TAMANHO_CHUNK, bz0 = cz * TAMANHO_CHUNK;
  const dx = Math.max(0, bx0 - ax1, ax0 - (bx0 + TAMANHO_CHUNK));
  const dz = Math.max(0, bz0 - az1, az0 - (bz0 + TAMANHO_CHUNK));
  return Math.max(dx, dz);
}

/** O chunk `(cx, cz)` cruza a caixa `r` ampliada por `margem` (sem alocar)? */
function chunkCruza(cx: number, cz: number, r: Caixa, margem = 0): boolean {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  return x0 < r.x1 + margem && x0 + TAMANHO_CHUNK > r.x0 - margem && z0 < r.z1 + margem && z0 + TAMANHO_CHUNK > r.z0 - margem;
}

/**
 * Os chunks (sem repetição) de uma lista de origens, com o grupo de cada um
 * (para ordenar) e a chave: refeitos só quando as origens mudam (a fila os
 * percorre todo quadro). A consulta à cena (`chunkMontado`, `chunkTemDados`)
 * ainda monta a chave `cx,cz` dela: ~0,07 µs cada em Node.
 */
class ChunksDasOrigens {
  /** `[ox, oz, grupo]` de cada origem pedida (as `n` primeiras valem). */
  private readonly origens: number[] = [];
  private n = 0;
  /** Quantas origens a lista montada tem (-1: nunca montou). */
  private nMontada = -1;
  private mudou = false;
  readonly cx: number[] = [];
  readonly cz: number[] = [];
  readonly chave: string[] = [];
  readonly grupo: number[] = [];

  /** Começa a lista de origens deste quadro. */
  comecar(): this {
    this.n = 0;
    this.mudou = false;
    return this;
  }

  /** A origem seguinte, com o grupo dos chunks dela. */
  somar(o: readonly [number, number], g = 0): this {
    const i = this.n * 3;
    const v = this.origens;
    if (v[i] !== o[0] || v[i + 1] !== o[1] || v[i + 2] !== g) {
      v[i] = o[0];
      v[i + 1] = o[1];
      v[i + 2] = g;
      this.mudou = true;
    }
    this.n++;
    return this;
  }

  /** Fecha a lista: refaz os chunks só se as origens mudaram. */
  terminar(): this {
    if (!this.mudou && this.n === this.nMontada) return this;
    this.nMontada = this.n;
    this.cx.length = 0;
    this.cz.length = 0;
    this.chave.length = 0;
    this.grupo.length = 0;
    const vistos = new Set<string>();
    for (let i = 0; i < this.n; i++) {
      const g = this.origens[i * 3 + 2];
      for (const [cx, cz] of chunksDeOrigem(this.origens[i * 3], this.origens[i * 3 + 1])) {
        const k = chaveChunk(cx, cz);
        if (vistos.has(k)) continue;
        vistos.add(k);
        this.cx.push(cx);
        this.cz.push(cz);
        this.chave.push(k);
        this.grupo.push(g);
      }
    }
    return this;
  }

  /** Atalho: uma ou duas origens do grupo 0. */
  de(a: readonly [number, number], b?: readonly [number, number]): this {
    this.comecar().somar(a);
    if (b) this.somar(b);
    return this.terminar();
  }

  get tamanho(): number {
    return this.cx.length;
  }
}

/** Os dados de chunk do Worker guardados até a cena poder recebê-los. */
interface ChunkGuardado {
  cx: number;
  cz: number;
  dados: DadosDoChunk;
}

/** Um pedido de janela ao Worker (o que voltou e com quantos selos). */
interface PedidoJanela {
  id: number;
  origem: [number, number];
  chaves: Set<string>;
  janela: boolean;
  selos: number;
  enviadoEm: number;
  /** Quadros desde que o prazo venceu, e quando foi o primeiro deles. */
  vencido?: { quadros: number; desde: number };
}

/** Uma janela em preparo (W1 ou W2). */
interface JanelaFila<C> {
  chave: string;
  origem: [number, number];
  criadaEm: number;
  /** Os dados da janela já foram pedidos ao Worker. */
  pedida: boolean;
  dados: { mapa: MapaGerado; vegetacao: VegetacaoMapa; estatico?: EstaticoJanela } | null;
  workerMs: number;
  cloneMs: number | null;
  mundo: Mundo | null;
  superficie: Superficie | null;
  agua: Agua | null;
  extras?: unknown;
  extrasFeito: boolean;
  conteudo: C | null;
  msDados: number;
  msCena: number;
  prontaLogada: boolean;
  /** Quadros seguidos fora de W1/W2 (sai em `PREFETCH_DISCORDANCIA_QUADROS`). */
  foraDosAlvos: number;
}

export class CoordenadorFila<C extends ConteudoFila> implements CoordenadorStreaming {
  private readonly deps: DepsFila<C>;
  private get margem(): number {
    return this.deps.margem?.() ?? MARGEM_SHIFT;
  }
  private porta: PortaPreparo | null = null;
  private _workerFalhou = false;
  /** As janelas em preparo por chave de origem (no máximo W1 e W2). */
  private readonly janelas = new Map<string, JanelaFila<C>>();
  /** Dados de chunk do Worker que a cena ainda não recebeu. */
  private readonly dadosChunk = new Map<string, ChunkGuardado>();
  /** O pedido de janela em voo (no máximo um). */
  private emVooJanela: PedidoJanela | null = null;
  /** Todos os pedidos de janela sem resposta (B21: a resposta atrasada ainda serve). */
  private readonly pedidosJanela = new Map<number, PedidoJanela>();
  private prefetchId = 0;
  private _emVoo = 0;
  private _vigiaEstourou = false;
  private readonly pedidosChunks = new Map<number, (dados: DadosChunks | null) => void>();
  private pedidosChunksId = 0;
  private _janelaPendente: { origemX: number; origemZ: number } | null = null;
  /**
   * AC18: o Worker de socorro. Só recebe o pedido dos
   * DADOS da janela pendente (sem chunks) quando a fila ainda não os tem: o
   * Worker da fila é serial e, ocupado com chunks, deixava a troca chegar à
   * borda sem a janela (registro da 0.1.169: 2,1 s parado).
   */
  private socorro: PortaPreparo | null = null;
  private socorroFalhou = false;
  private emVooSocorro: PedidoJanela | null = null;
  /**
   * RV1: pedidos do socorro largados (a pendente virou outra janela com eles
   * em voo). A resposta tardia ainda vale (vai à janela ou às órfãs) com os
   * selos do pedido; se o socorro cair, as janelas deles voltam a ser pedidas.
   */
  private readonly socorroLargados = new Map<number, PedidoJanela>();
  /** RV1: o id do pedido de aquecimento do socorro (descartável; null: nenhum em voo). */
  private aquecendoSocorro: number | null = null;
  /** AC18: os dados de janela que chegaram sem a janela (ela pode voltar a ser alvo). */
  private readonly orfas = new Map<string, { dados: NonNullable<JanelaFila<C>['dados']>; workerMs: number; cloneMs: number | null; selos: number }>();
  /** AC18: desde quando o corpo espera na borda da `Mundo` pela janela (null: não espera). */
  private bordaDesde: number | null = null;
  /** DO1: o chunk da pegada, sem dados, cujo refeito a fila espera, e desde quando. */
  private semDados: { chave: string; desde: number } | null = null;
  /** DO1: o chunk da pegada com dados e sem montar: o primeiro da montagem deste quadro. */
  private urgente: [number, number] | null = null;
  /** B115: o chunk a que a câmera chega antes dos dados do Worker: a grama dele se planta aqui, no orçamento do quadro. */
  private aPlantar: { chunk: [number, number]; fonte: FonteChunk; sobra: boolean } | null = null;
  /** B115: o último pedido de janela passou de `WORKER_ATRASADO_MS`. */
  private workerAtrasado = false;
  private _adiamentos = 0;
  private _deslocamentos = 0;
  private _ultimoShiftMs = 0;
  /** Chaves de W1 e W2 deste quadro. */
  private w1: string | null = null;
  private w2: string | null = null;
  /** L4.6: quadros até a troca para W1 e para W2 (0 com a troca pendente; Infinity sem previsão). */
  private t1 = Infinity;
  private t2 = Infinity;
  /** O que sobrou da última troca (fatiada): um por quadro. */
  private readonly fatias: Array<() => void> = [];
  private trocouNoQuadro = false;
  /** DS37: quadros desde a última troca. */
  private desdeATroca = Infinity;
  // Leitura do quadro para a prioridade.
  private peg: Caixa | null = null;
  private vx = 0;
  private vz = 0;
  private corpoX = 0;
  private corpoZ = 0;
  /** A velocidade do último quadro COM movimento e quantos quadros sem mover desde ele. */
  private ultimoVx = 0;
  private ultimoVz = 0;
  private quadrosSemMover = QUADROS_PARADO;
  /** Quantos selos (`deps.edicoes`) a fila já viu. */
  private selosVistos = 0;
  /** O conjunto protegido do despejo mudou (refeito só então). */
  private protecaoSuja = true;
  private protecaoOx = Number.NaN;
  private protecaoOz = Number.NaN;
  // Listas reaproveitadas entre quadros (a fila roda todo quadro).
  private readonly candFalta1 = new ChunksDasOrigens();
  private readonly candFaltaA = new ChunksDasOrigens();
  private readonly candFaltaB = new ChunksDasOrigens();
  private readonly candMontagem = new ChunksDasOrigens();
  private readonly bufFaltaA: Array<[number, number]> = [];
  private readonly bufFaltaB: Array<[number, number]> = [];
  private readonly bufOrdem: Array<[number, number]> = [];
  private readonly bufIdx: number[] = [];
  private readonly bufPrio: number[] = [];
  private readonly bufJanelas: Array<JanelaFila<C>> = [];
  /** L7: média móvel (ms) de cada etapa da fase `dados` (a previsão do orçamento). */
  private readonly estimativas = new Map<EtapaStreaming, number>();

  constructor(deps: DepsFila<C>) {
    this.deps = deps;
    // Os selos do save já estão em tudo o que nasce daqui em diante.
    this.selosVistos = deps.edicoes?.().length ?? 0;
  }

  // --- estado público -------------------------------------------------------

  /** Resumo de W1 (a próxima troca); `null` sem janela em preparo. */
  get prefetch(): ResumoPrefetch | null {
    const j = (this.w1 ? this.janelas.get(this.w1) : undefined) ?? this.janelas.values().next().value;
    if (!j) return null;
    return {
      origem: j.origem,
      fase: this.fase(j),
      workerMs: j.workerMs,
      mapa: j.dados?.mapa ?? null,
      vegetacao: j.dados?.vegetacao ?? null,
      mundo: j.mundo,
      agua: j.agua,
    };
  }

  get pendente(): [number, number] | null {
    return this._janelaPendente ? [this._janelaPendente.origemX, this._janelaPendente.origemZ] : null;
  }

  get adiamentos(): number {
    return this._adiamentos;
  }

  get deslocamentos(): number {
    return this._deslocamentos;
  }

  get ultimoShiftMs(): number {
    return this._ultimoShiftMs;
  }

  get workerFalhou(): boolean {
    return this._workerFalhou;
  }

  get workerAtivo(): boolean {
    return this.porta !== null;
  }

  /** DO1: há Worker para calcular o que falta. */
  private get temWorker(): boolean {
    return this.porta !== null && !this._workerFalhou && !this._vigiaEstourou;
  }

  private foraDaMundo(): boolean {
    const pos = this.deps.corpo();
    const x = pos.x / PX_CELULA, z = pos.y / PX_CELULA;
    return !(x >= 0 && z >= 0 && x <= LARGURA_JANELA && z <= ALTURA_JANELA);
  }

  /**
   * DO1: o corpo foi posto fora da `Mundo` e a janela de lá está sendo
   * preparada: o jogo espera (a `Mundo` barra o passo, então andando não acontece).
   */
  get salto(): boolean {
    return this.foraDaMundo() && this.temWorker && (this.bordaDesde === null || this.agora() - this.bordaDesde <= ESPERA_SALTO_MS);
  }

  /** Origens das janelas em preparo (teste e relatório). */
  get origensEmPreparo(): Array<[number, number]> {
    return [...this.janelas.values()].map((j) => [j.origem[0], j.origem[1]]);
  }

  /** Quantos chunks têm dados do Worker guardados à espera da cena. */
  get chunksGuardados(): number {
    return this.dadosChunk.size;
  }

  /** Efeitos da última troca que ainda faltam (troca fatiada). */
  get fatiasPendentes(): number {
    return this.fatias.length;
  }

  janelasEmPreparo(): JanelaEmPreparo[] {
    const out: JanelaEmPreparo[] = [];
    for (const j of this.janelas.values()) {
      if (j.dados) out.push({ mapa: j.dados.mapa, vegetacao: j.dados.vegetacao, mundo: j.mundo, agua: j.agua });
    }
    return out;
  }

  private agora(): number {
    return this.deps.agora();
  }

  // --- Worker ----------------------------------------------------------------

  iniciarPrefetch(): void {
    if (this.porta || this._workerFalhou) return;
    try {
      this.porta = this.deps.criarPorta({
        resposta: (r) => this.receberResposta(r),
        erro: (mensagem) => this.falhaDoWorker(mensagem),
      });
    } catch (err) {
      this._workerFalhou = true;
      this.deps.log.aviso('GALAPAGO_PREFETCH_ERRO', err instanceof Error ? err.message : String(err));
      return;
    }
    if (this.socorro || this.socorroFalhou) return;
    // AC18: o de socorro nasce junto (ocioso), para não pagar a partida a frio
    // justamente quando a troca está pendente. RV1 (2026-12-18, Chromium do
    // contêiner, build de produção): ocioso ele pesa ~1,1 MB de heap usado
    // (2,3 MB alocado; ~9/16 MB depois da 1ª janela, que se paga de qualquer
    // jeito). Nascer só na 1ª troca pendente não dá quadro longo (`new Worker`
    // 0,2 ms), mas a 1ª resposta chega mais tarde: 605–767 ms contra 531–653 ms
    // ocioso (~+60–80 ms; ~2× no celular), em cima do socorro frio que já
    // beira o teto de `ESPERA_BORDA_MS`. Fica no boot.
    try {
      this.socorro = this.deps.criarPorta({
        resposta: (r) => this.receberSocorro(r),
        erro: (mensagem) => this.falhaDoSocorro(mensagem),
      });
    } catch (err) {
      this.socorroFalhou = true;
      this.deps.log.aviso('GALAPAGO_SOCORRO', { erro: err instanceof Error ? err.message : String(err) });
      return;
    }
    this.aquecerSocorro();
  }

  /**
   * RV1: o 1º pedido de um Worker novo é frio (600–720 ms no Node contra
   * 72–213 ms dos seguintes: JIT e memória da semente). No boot, atrás da tela
   * de carga, o socorro prepara a janela atual uma vez e responde só o tempo
   * (`aquecer`): a resposta é descartada sem tocar em janelas, órfãs, voos.
   * Chromium do contêiner (build de produção): 1ª resposta real 435–506 ms
   * sem aquecer, 43–68 ms depois dele; o aquecimento leva ~0,5–0,66 s no
   * Worker e responde 19 bytes; boot 13,6–14,7 s com × 13,8–14,7 s sem.
   */
  private aquecerSocorro(): void {
    if (!this.socorro) return;
    const origem = this.deps.gerente.origem;
    const edicoes = this.deps.edicoes?.() ?? [];
    const id = ++this.prefetchId;
    this.aquecendoSocorro = id;
    this.socorro.enviar({
      estatico: true,
      id,
      origemX: origem[0],
      origemZ: origem[1],
      semente: this.deps.gerente.semente,
      chunks: [],
      ...(edicoes.length ? { edicoes: edicoes.map((e) => ({ ...e })) } : {}),
      janela: true,
      aquecer: true,
    });
  }

  /** AC18: o Worker de socorro falhou: some (a fila segue com o dela). */
  private falhaDoSocorro(mensagem: string): void {
    this.socorroFalhou = true;
    this.socorro?.encerrar();
    this.socorro = null;
    this.aquecendoSocorro = null;
    this.soltarSocorro();
    this.deps.log.aviso('GALAPAGO_SOCORRO', { erro: mensagem });
  }

  /** O pedido do socorro em voo não volta: a janela pode ser pedida de novo (pela fila). */
  private soltarSocorro(): void {
    const voos = [...this.socorroLargados.values()];
    if (this.emVooSocorro) voos.push(this.emVooSocorro);
    this.emVooSocorro = null;
    this.socorroLargados.clear();
    for (const voo of voos) {
      const j = this.janelas.get(chaveOrigem(voo.origem));
      if (j && !j.dados) j.pedida = false;
    }
  }

  /** AC18: a resposta do socorro (só os dados de uma janela). */
  private receberSocorro(r: RespostaPreparo): void {
    if (r.id === this.aquecendoSocorro) {
      // RV1: o aquecimento do boot: só o tempo, descartado.
      this.aquecendoSocorro = null;
      this.deps.log.info('GALAPAGO_SOCORRO', { aquecido: Number(r.ms.toFixed(1)) });
      return;
    }
    const atual = this.emVooSocorro;
    let meta: PedidoJanela | undefined;
    if (atual && atual.id === r.id) {
      meta = atual;
      this.emVooSocorro = null;
    } else {
      // RV1: a resposta de um pedido largado (ou de outro id: não é a do voo atual).
      meta = this.socorroLargados.get(r.id);
      this.socorroLargados.delete(r.id);
    }
    const d = r.dados;
    if (d?.mapa) this.adotarDados(d, r, meta?.selos ?? d.mapa.edicoesGrama ?? 0);
    this.escalonar();
  }

  /**
   * Os dados de uma janela chegaram: vão para ela (se ainda não tem) ou, sem
   * ela (o alvo mudou com o pedido em voo), ficam guardados (AC18) — antes
   * eram jogados fora e a janela, de volta como alvo, era pedida de novo.
   */
  private adotarDados(d: DadosJanelaPreparados, r: RespostaPreparo, selos: number): void {
    const chave = chaveOrigem(d.mapa.origem);
    const dados = { mapa: d.mapa, vegetacao: d.vegetacao, ...(d.estatico ? { estatico: d.estatico } : {}) };
    // Os dados da janela servem a quem tem a MESMA origem, qualquer que seja
    // o id (B21: a resposta atrasada de um vigia estourado ainda vale).
    const j = this.janelas.get(chave);
    if (j) {
      if (!j.dados) {
        j.dados = dados;
        j.pedida = true;
        j.workerMs = r.ms;
        j.cloneMs = r.clone ?? null;
      }
      return;
    }
    this.orfas.delete(chave);
    this.orfas.set(chave, { dados, workerMs: r.ms, cloneMs: r.clone ?? null, selos });
    while (this.orfas.size > MAX_ORFAS) this.orfas.delete(this.orfas.keys().next().value as string);
  }

  /**
   * AC18: com a troca pendente e os dados da janela dela sem resposta (e sem
   * o pedido deles em voo na fila), o socorro prepara só os dados.
   */
  private escalonarSocorro(): void {
    const pendente = this._janelaPendente;
    if (!this.socorro || !pendente) return;
    const vooS = this.emVooSocorro;
    if (vooS) {
      if (vooS.origem[0] === pendente.origemX && vooS.origem[1] === pendente.origemZ) return;
      // RV1: a pendente virou outra janela (o animal mudou de borda) com o
      // pedido em voo: o socorro larga o pedido (a resposta tardia vai às
      // órfãs, ou à janela se ela ainda for alvo) e pode pedir a nova.
      this.socorroLargados.set(vooS.id, vooS);
      this.emVooSocorro = null;
      this.deps.log.info('GALAPAGO_SOCORRO', { largou: vooS.origem, pendente: [pendente.origemX, pendente.origemZ] });
    }
    // A pendente voltou a uma janela largada ainda em voo: retoma o pedido (sem repetir).
    for (const [id, l] of this.socorroLargados) {
      if (l.origem[0] !== pendente.origemX || l.origem[1] !== pendente.origemZ) continue;
      this.socorroLargados.delete(id);
      this.emVooSocorro = l;
      return;
    }
    const j = this.janelas.get(chaveOrigem([pendente.origemX, pendente.origemZ]));
    if (!j || j.dados || this.deps.falta?.(j.origem)) return;
    const voo = this.emVooJanela;
    if (voo && voo.janela && voo.origem[0] === j.origem[0] && voo.origem[1] === j.origem[1]) return;
    const edicoes = this.deps.edicoes?.() ?? [];
    const id = ++this.prefetchId;
    this.emVooSocorro = { id, origem: [j.origem[0], j.origem[1]], chaves: new Set(), janela: true, selos: edicoes.length, enviadoEm: this.agora() };
    j.pedida = true;
    this.deps.log.info('GALAPAGO_SOCORRO', {
      origem: j.origem,
      fila: voo ? { origem: voo.origem, janela: voo.janela, chunks: voo.chaves.size, ms: Number((this.agora() - voo.enviadoEm).toFixed(1)) } : null,
    });
    this.socorro.enviar({
      estatico: true,
      id,
      origemX: j.origem[0],
      origemZ: j.origem[1],
      semente: this.deps.gerente.semente,
      chunks: [],
      ...(edicoes.length ? { edicoes: edicoes.map((e) => ({ ...e })) } : {}),
      janela: true,
    });
  }

  pedirChunks(
    origem: [number, number],
    chunks: ReadonlyArray<readonly [number, number]>,
    edicoes: readonly EdicaoRelevo[],
    responder: (dados: DadosChunks | null) => void
  ): boolean {
    if (!this.porta || this._workerFalhou) return false;
    const id = -++this.pedidosChunksId;
    this.pedidosChunks.set(id, responder);
    this._emVoo++;
    this.porta.enviar({
      id,
      origemX: origem[0],
      origemZ: origem[1],
      semente: this.deps.gerente.semente,
      chunks: chunks.map(([cx, cz]) => [cx, cz] as [number, number]),
      ...(edicoes.length ? { edicoes: edicoes.map((e) => ({ ...e })) } : {}),
      soChunks: true,
    });
    return true;
  }

  private falhaDoWorker(mensagem: string): void {
    this._workerFalhou = true;
    this.porta?.encerrar();
    this.porta = null;
    this.emVooJanela = null;
    this.protecaoSuja = true;
    this.pedidosJanela.clear();
    const pendentes = [...this.pedidosChunks.values()];
    this.pedidosChunks.clear();
    for (const responder of pendentes) responder(null);
    this.deps.log.aviso('GALAPAGO_PREFETCH_ERRO', mensagem);
  }

  private receberResposta(r: RespostaPreparo): void {
    const tMsg = this.agora();
    this._emVoo = Math.max(0, this._emVoo - 1);
    if (this._emVoo === 0) this._vigiaEstourou = false;
    const cratera = this.pedidosChunks.get(r.id);
    if (cratera) {
      this.pedidosChunks.delete(r.id);
      cratera(r.chunks ?? null);
      this.escalonar();
      return;
    }
    const meta = this.pedidosJanela.get(r.id);
    this.pedidosJanela.delete(r.id);
    if (this.emVooJanela && this.emVooJanela.id === r.id) {
      this.workerAtrasado = tMsg - this.emVooJanela.enviadoEm > WORKER_ATRASADO_MS;
      this.emVooJanela = null;
      this.protecaoSuja = true;
    }
    const d: DadosJanelaPreparados | undefined = r.dados ?? undefined;
    if (d?.mapa) this.adotarDados(d, r, meta?.selos ?? d.mapa.edicoesGrama ?? 0);
    const parte: DadosChunks | undefined = d ?? r.chunks;
    if (parte) this.guardarChunks(parte, meta?.selos ?? d?.mapa.edicoesGrama ?? 0);
    // O pedido seguinte sai agora, sem esperar a troca.
    this.escalonar();
    const msMsg = this.agora() - tMsg;
    if (msMsg > LIMIAR_TAREFA_MS) {
      this.deps.log.info('GALAPAGO_TAREFA', { onde: 'worker_msg', ms: Number(msMsg.toFixed(1)) });
    }
  }

  /**
   * Separa a resposta por chunk e guarda o que a cena ainda não tem. Chunk que
   * um selo feito depois do pedido alcança fica de fora (os dados dele estão
   * velhos): volta a faltar e é pedido de novo.
   */
  private guardarChunks(parte: DadosChunks, selos: number): void {
    const { cena } = this.deps;
    const edicoes = this.deps.edicoes?.() ?? [];
    if (parte.chunksMapa?.length) cena.guardarMapa(parte.chunksMapa);
    const porChave = new Map<string, ChunkGuardado>();
    const de = (cx: number, cz: number): ChunkGuardado => {
      const k = chaveChunk(cx, cz);
      let e = porChave.get(k);
      if (!e) porChave.set(k, (e = { cx, cz, dados: { lote: null, baseSelos: selos } }));
      return e;
    };
    for (const g of parte.gramaChunks) de(g.cx, g.cz).dados.lote = g.lote;
    for (const m of parte.margens ?? []) de(m.cx, m.cz).dados.agua = m;
    for (const f of parte.floras ?? []) de(f.cx, f.cz).dados.flora = f;
    for (const [k, e] of porChave) {
      if (cena.chunkTemDados(e.cx, e.cz)) continue;
      if (selosAlcancamChunk(edicoes, selos, e.cx, e.cz)) continue;
      this.dadosChunk.set(k, e);
      this.protecaoSuja = true;
    }
  }

  /**
   * Selo novo (cratera/aterro): os dados de chunk guardados que ele alcança
   * estão velhos e saem; os chunks da cena com dados do Worker que ele alcança
   * e que não começaram voltam a "sem dados" (a fila os pede de novo ao
   * Worker; sem isto a cena calcularia margem, lâmina e flora no quadro). Os
   * da fila de refeitos ficam com a cena (ela mesma pede os dados deles).
   */
  private verSelos(): void {
    const edicoes = this.deps.edicoes?.();
    const n = edicoes?.length ?? 0;
    if (n === this.selosVistos) return;
    const desde = this.selosVistos;
    this.selosVistos = n;
    if (!edicoes || n < desde) return;
    const { cena } = this.deps;
    for (const [k, e] of this.dadosChunk) {
      if (!selosAlcancamChunk(edicoes, e.dados.baseSelos, e.cx, e.cz)) continue;
      this.dadosChunk.delete(k);
      this.protecaoSuja = true;
    }
    for (let s = desde; s < n; s++) {
      for (const [cx, cz] of chunksAlcancados(edicoes[s])) {
        if (cena.refeitoPendente(cx, cz)) continue;
        cena.soltarDadosVelhos(cx, cz);
      }
    }
  }

  /** O próximo pedido de janela ao Worker, se nenhum está em voo. */
  private escalonar(): void {
    if (!this.porta || this._workerFalhou || this.emVooJanela || this._vigiaEstourou) return;
    const semFalta = (chave: string | null): JanelaFila<C> | undefined => {
      const j = chave ? this.janelas.get(chave) : undefined;
      return j && !this.deps.falta?.(j.origem) ? j : undefined;
    };
    const j1 = semFalta(this.w1);
    if (!j1) {
      // DO1: sem janela seguinte (ou com ela à espera do plano da montanha), os da atual que ainda faltam (depois de um salto).
      const { origem } = this.deps.gerente;
      const faltam = this.faltandoEm(this.candFaltaA.de(origem), this.bufFaltaA);
      if (faltam.length) this.enviar(origem, false, this.lote(faltam, origem));
      return;
    }
    const j2 = semFalta(this.w2);
    const atual = this.deps.gerente.origem;
    // 1. Os dados da janela W1 (com os chunks mais urgentes dela).
    if (!j1.dados && !j1.pedida) {
      this.enviar(j1.origem, true, this.lote(this.faltandoEm(this.candFalta1.de(j1.origem), this.bufFaltaB), j1.origem));
      return;
    }
    // L4 (medido na diagonal 8,76 / zoom 25): o Worker fica perto de 100% de uso
    // e os chunks fora da tela de W1 seguravam os dados de W2 até a troca seguinte
    // virar adiamento. Agora: 2. os dados de W2 SOZINHOS (mapa, vegetação e
    // estático, ~1/3 de um pedido de 3 chunks), para a fase `dados` dela andar
    // cedo; 3. os chunks de W1 ∪ atual pela urgência; 4. os de W2. (Os de W2
    // misturados pela urgência com os de W1 passavam na frente dos que a troca
    // para W1 exige: na diagonal a coluna de W2 entra na pegada antes da linha
    // de W1 — medido, 6 adiamentos em vez de 2.)
    // L4.6, por prazo: antes dos dados de W2, os chunks que a troca para W1
    // exige (os que vão cruzar a pegada + `MARGEM_NECESSARIA` até o instante
    // dela); depois dos dados de W2, os que a troca para W2 exige; o resto pela
    // urgência, W1 e a atual antes de W2.
    const grupoA = this.faltandoEm(this.candFaltaA.de(j1.origem, atual), this.bufFaltaA);
    const exigidoA = this.primeiroExigido(grupoA, this.t1);
    if (exigidoA) {
      const origem = dentro(j1.origem, exigidoA[0], exigidoA[1]) ? j1.origem : atual;
      this.enviar(origem, false, this.lote(this.exigidosPrimeiro(grupoA, this.t1), origem));
      return;
    }
    if (j2 && !j2.dados && !j2.pedida) {
      this.enviar(j2.origem, true, []);
      return;
    }
    if (j2) {
      const grupoB = this.faltandoEm(this.candFaltaB.de(j2.origem), this.bufFaltaB);
      if (this.primeiroExigido(grupoB, this.t2)) {
        this.enviar(j2.origem, false, this.lote(this.exigidosPrimeiro(grupoB, this.t2), j2.origem));
        return;
      }
    }
    if (grupoA.length) {
      const [cx, cz] = grupoA[0];
      const origem = dentro(j1.origem, cx, cz) ? j1.origem : atual;
      this.enviar(origem, false, this.lote(grupoA, origem));
      return;
    }
    if (!j2) return;
    const grupoB = this.faltandoEm(this.candFaltaB.de(j2.origem), this.bufFaltaB);
    if (grupoB.length) this.enviar(j2.origem, false, this.lote(grupoB, j2.origem));
  }

  /**
   * Chunks das janelas dadas sem dados (nem guardados, nem em voo, nem na
   * cena, nem refeitos de uma cratera — a cena pede os dados desses), por
   * urgência. Devolve `buf` (reaproveitado entre quadros).
   */
  private faltandoEm(cand: ChunksDasOrigens, buf: Array<[number, number]>): Array<[number, number]> {
    const { cena } = this.deps;
    const idx = this.bufIdx;
    const prio = this.bufPrio;
    idx.length = 0;
    buf.length = 0;
    const voo = this.emVooJanela?.chaves;
    for (let i = 0; i < cand.tamanho; i++) {
      const cx = cand.cx[i];
      const cz = cand.cz[i];
      const k = cand.chave[i];
      if (this.dadosChunk.has(k) || voo?.has(k) || cena.chunkTemDados(cx, cz) || cena.refeitoPendente(cx, cz)) continue;
      prio[i] = this.prioridade(cx, cz);
      idx.push(i);
    }
    if (!idx.length) return buf;
    // Empate: a ordem das janelas (W1 primeiro).
    if (idx.length > 1) idx.sort((a, b) => prio[a] - prio[b] || a - b);
    for (const i of idx) buf.push([cand.cx[i], cand.cz[i]]);
    return buf;
  }

  /**
   * L4.6: o chunk vai estar na pegada + `MARGEM_NECESSARIA` até `prazo`
   * quadros (a pegada andando com o corpo)? Sem pegada, todos são exigidos (a
   * troca espera os 25).
   */
  private exigido(cx: number, cz: number, prazo: number): boolean {
    const peg = this.peg;
    if (!peg) return true;
    const m = MARGEM_NECESSARIA;
    const x0 = cx * TAMANHO_CHUNK;
    const z0 = cz * TAMANHO_CHUNK;
    return tempoAteRetanguloEm(x0 - m, z0 - m, x0 + TAMANHO_CHUNK + m, z0 + TAMANHO_CHUNK + m, peg, this.vx, this.vz) <= prazo;
  }

  /** O primeiro chunk exigido até `prazo` na lista (já pela urgência), ou null; sem pegada, null (sem prazo, a ordem de urgência). */
  private primeiroExigido(lista: Array<[number, number]>, prazo: number): [number, number] | null {
    if (!this.peg) return null;
    for (const c of lista) if (this.exigido(c[0], c[1], prazo)) return c;
    return null;
  }

  /** A lista com os exigidos até `prazo` na frente (o lote começa por eles). */
  private exigidosPrimeiro(lista: Array<[number, number]>, prazo: number): Array<[number, number]> {
    const sim: Array<[number, number]> = [];
    const nao: Array<[number, number]> = [];
    for (const c of lista) (this.exigido(c[0], c[1], prazo) ? sim : nao).push(c);
    return sim.concat(nao);
  }

  /** Até `LOTE_CHUNKS` chunks contíguos (4-vizinhos), o primeiro da lista e os mais urgentes em volta. */
  private lote(lista: Array<[number, number]>, origem: readonly [number, number]): Array<[number, number]> {
    const candidatos = lista.filter(([cx, cz]) => dentro(origem, cx, cz));
    if (!candidatos.length) return [];
    const escolhidos: Array<[number, number]> = [candidatos[0]];
    while (escolhidos.length < LOTE_CHUNKS) {
      const prox = candidatos.find(
        (c) => !escolhidos.includes(c) && escolhidos.some((e) => Math.abs(e[0] - c[0]) + Math.abs(e[1] - c[1]) === 1)
      );
      if (!prox) break;
      escolhidos.push(prox);
    }
    return escolhidos;
  }

  private enviar(origem: readonly [number, number], janela: boolean, chunks: Array<[number, number]>): void {
    if (!this.porta) return;
    const edicoes = this.deps.edicoes?.() ?? [];
    const id = ++this.prefetchId;
    const meta: PedidoJanela = {
      id,
      origem: [origem[0], origem[1]],
      chaves: new Set(chunks.map(([cx, cz]) => chaveChunk(cx, cz))),
      janela,
      selos: edicoes.length,
      enviadoEm: this.agora(),
    };
    this.emVooJanela = meta;
    this.protecaoSuja = true;
    this.pedidosJanela.set(id, meta);
    if (janela) {
      const j = this.janelas.get(chaveOrigem(origem));
      if (j) j.pedida = true;
    }
    this._emVoo++;
    this.porta.enviar({
      estatico: janela,
      id,
      origemX: origem[0],
      origemZ: origem[1],
      semente: this.deps.gerente.semente,
      chunks: chunks.map(([cx, cz]) => [cx, cz] as [number, number]),
      ...(edicoes.length ? { edicoes: edicoes.map((e) => ({ ...e })) } : {}),
      janela,
    });
  }

  // --- prioridade -------------------------------------------------------------

  /** Tempo (quadros) até o chunk entrar na tela; sem pegada, a distância ao corpo. */
  private prioridade(cx: number, cz: number): number {
    const peg = this.peg;
    if (peg) {
      const x0 = cx * TAMANHO_CHUNK;
      const z0 = cz * TAMANHO_CHUNK;
      const t = tempoAteRetanguloEm(x0, z0, x0 + TAMANHO_CHUNK, z0 + TAMANHO_CHUNK, peg, this.vx, this.vz);
      return Number.isFinite(t) ? t : distanciaDoChunk(cx, cz, peg.x0, peg.z0, peg.x1, peg.z1) / VEL_NOMINAL + PENALIDADE_FORA;
    }
    return distanciaDoChunk(cx, cz, this.corpoX, this.corpoZ, this.corpoX, this.corpoZ) / VEL_NOMINAL;
  }

  /** Lê o quadro: corpo, velocidade, pegada, W1 e W2. */
  private lerQuadro(): void {
    const { gerente } = this.deps;
    const pos = this.deps.corpo();
    const anterior = this.deps.corpoAnterior();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    // A velocidade do último quadro COM movimento: um quadro sem passo de
    // física (120 Hz, jitter, gesto planejando) não vira "parado"; só
    // `QUADROS_PARADO` quadros seguidos sem andar.
    const qx = (pos.x - anterior.x) / PX_CELULA;
    const qz = (pos.y - anterior.y) / PX_CELULA;
    if (Math.hypot(qx, qz) >= 1e-4) {
      this.ultimoVx = qx;
      this.ultimoVz = qz;
      this.quadrosSemMover = 0;
    } else if (this.quadrosSemMover < QUADROS_PARADO) {
      this.quadrosSemMover++;
    }
    // DO1: o salto não é velocidade.
    if (this.salto) this.quadrosSemMover = QUADROS_PARADO;
    const andando = this.quadrosSemMover < QUADROS_PARADO;
    const dir = andando ? { x: this.ultimoVx, z: this.ultimoVz } : { x: 0, z: 0 };
    const [ox, oz] = gerente.origem;
    this.vx = dir.x;
    this.vz = dir.z;
    this.corpoX = ox + localX;
    this.corpoZ = oz + localZ;
    this.peg = this.deps.pegada?.() ?? null;
    const parado = !andando;
    const direcao = parado
      ? direcaoMaisProxima(ox, oz, localX, localZ, this.margem, PREFETCH_DISTANCIA)
      : direcaoPeloMovimento(dir, localX, localZ, this.margem);
    const pendente = this._janelaPendente;
    const alvo = pendente
      ? { origem: [pendente.origemX, pendente.origemZ] as [number, number], dx: pendente.origemX - ox, dz: pendente.origemZ - oz }
      : gerente.aproximacao(localX, localZ, PREFETCH_DISTANCIA, this.margem, direcao);
    this.t1 = Infinity;
    this.t2 = Infinity;
    if (alvo.dx === 0 && alvo.dz === 0) {
      this.w1 = null;
      this.w2 = null;
      return;
    }
    this.w1 = chaveOrigem(alvo.origem);
    this.w2 = null;
    if (pendente) this.t1 = 0;
    if (parado) return;
    if (!pendente) {
      const [primeira] = preverSequencia(ox, oz, localX, localZ, dir, this.margem, 1);
      if (primeira && primeira.origem[0] === alvo.origem[0] && primeira.origem[1] === alvo.origem[1]) this.t1 = primeira.tempo;
    }
    // W2: a troca seguinte a W1 pela mesma trajetória, com o corpo rebaseado para W1.
    const [seguinte] = preverSequencia(alvo.origem[0], alvo.origem[1], localX - alvo.dx, localZ - alvo.dz, dir, this.margem, 1);
    if (seguinte) {
      this.w2 = chaveOrigem(seguinte.origem);
      this.t2 = seguinte.tempo;
    }
  }

  // --- janelas em preparo ---------------------------------------------------

  private criarJanela(chave: string): JanelaFila<C> {
    const [x, z] = chave.split(',').map(Number);
    const j: JanelaFila<C> = {
      chave,
      origem: [x, z],
      criadaEm: this.agora(),
      pedida: false,
      dados: null,
      workerMs: 0,
      cloneMs: null,
      mundo: null,
      superficie: null,
      agua: null,
      extrasFeito: false,
      conteudo: null,
      msDados: 0,
      msCena: 0,
      prontaLogada: false,
      foraDosAlvos: 0,
    };
    // AC18: os dados que chegaram quando ela não era alvo (sem selo novo desde o pedido).
    const orfa = this.orfas.get(chave);
    if (orfa) {
      this.orfas.delete(chave);
      if (orfa.selos === (this.deps.edicoes?.().length ?? 0)) {
        j.dados = orfa.dados;
        j.pedida = true;
        j.workerMs = orfa.workerMs;
        j.cloneMs = orfa.cloneMs;
      }
    }
    this.janelas.set(chave, j);
    this.protecaoSuja = true;
    return j;
  }

  private removerJanela(j: JanelaFila<C>): void {
    if (j.conteudo) this.deps.cena.descartarConteudo(j.conteudo);
    j.conteudo = null;
    this.janelas.delete(j.chave);
    this.protecaoSuja = true;
  }

  /** A janela preparada ainda serve para a posição atual (corpo perto da borda dela)? */
  private aindaPerto(j: JanelaFila<C>): boolean {
    const { gerente } = this.deps;
    const pos = this.deps.corpo();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    const ddx = j.origem[0] - gerente.origem[0];
    const ddz = j.origem[1] - gerente.origem[1];
    const folga = PREFETCH_DISTANCIA + PREFETCH_FOLGA;
    if (ddx > 0 && LARGURA_JANELA - this.margem - localX > folga) return false;
    if (ddx < 0 && localX - this.margem > folga) return false;
    if (ddz > 0 && ALTURA_JANELA - this.margem - localZ > folga) return false;
    if (ddz < 0 && localZ - this.margem > folga) return false;
    return true;
  }

  /**
   * W1 e W2 ficam (e nascem, se faltam). Uma janela que deixou de ser alvo (a
   * curva, o vagar, um quadro sem passo de física) fica mais um pouco — o
   * pedido, os dados e a montagem dela não se perdem se o alvo voltar — e sai
   * depois de `PREFETCH_DISCORDANCIA_QUADROS` quadros seguidos fora dos alvos,
   * quando o corpo se afasta dela (`aindaPerto`) ou para abrir lugar
   * (`MAX_JANELAS`: sai a mais antiga fora dos alvos). Sem alvo nenhum, ficam
   * as que ainda estão perto. Dado de chunk não sai.
   */
  private manterJanelas(): void {
    const w1 = this.w1;
    const w2 = this.w2;
    // (Apagar do Map durante a iteração é seguro: a entrada só não é visitada.)
    for (const j of this.janelas.values()) {
      if (j.chave === w1 || j.chave === w2) {
        j.foraDosAlvos = 0;
        continue;
      }
      if (w1 !== null) j.foraDosAlvos++;
      if (j.foraDosAlvos >= PREFETCH_DISCORDANCIA_QUADROS || !this.aindaPerto(j)) this.removerJanela(j);
    }
    if (w1 !== null && !this.janelas.has(w1)) this.criarJanela(w1);
    if (w2 !== null && !this.janelas.has(w2)) this.criarJanela(w2);
    while (this.janelas.size > MAX_JANELAS) {
      let velha: JanelaFila<C> | null = null;
      for (const j of this.janelas.values()) {
        if (j.chave === w1 || j.chave === w2) continue;
        velha = j;
        break;
      }
      if (!velha) break;
      this.removerJanela(velha);
    }
  }

  /**
   * As janelas na ordem da montagem: W1, W2 (sem alvo, as que ficaram). As
   * que deixaram de ser alvo não montam. Devolve uma lista reaproveitada.
   */
  private ordemJanelas(): Array<JanelaFila<C>> {
    const out = this.bufJanelas;
    out.length = 0;
    if (!this.w1) {
      for (const j of this.janelas.values()) out.push(j);
      return out;
    }
    const j1 = this.janelas.get(this.w1);
    if (j1) out.push(j1);
    const j2 = this.w2 ? this.janelas.get(this.w2) : undefined;
    if (j2) out.push(j2);
    return out;
  }

  /**
   * `despejar` da cena não solta chunk das janelas em preparo, com dados
   * guardados ou pedidos, nem os da janela atual mais `ANEL_GUARDA` chunks
   * (a coluna da frente de W2). Refeito só quando algo disso muda.
   */
  private proteger(): void {
    const [ox, oz] = this.deps.gerente.origem;
    if (!this.protecaoSuja && ox === this.protecaoOx && oz === this.protecaoOz) return;
    this.protecaoSuja = false;
    this.protecaoOx = ox;
    this.protecaoOz = oz;
    const chaves = new Set<string>(this.dadosChunk.keys());
    if (this.emVooJanela) for (const k of this.emVooJanela.chaves) chaves.add(k);
    for (const j of this.janelas.values()) {
      for (const [cx, cz] of chunksDeOrigem(j.origem[0], j.origem[1])) chaves.add(chaveChunk(cx, cz));
    }
    const cx0 = Math.floor(ox / TAMANHO_CHUNK) - ANEL_GUARDA;
    const cz0 = Math.floor(oz / TAMANHO_CHUNK) - ANEL_GUARDA;
    const lado = CHUNKS_JANELA + 2 * ANEL_GUARDA;
    for (let z = 0; z < lado; z++) for (let x = 0; x < lado; x++) chaves.add(chaveChunk(cx0 + x, cz0 + z));
    this.deps.cena.protegerChunks(chaves);
  }

  /**
   * A janela cujo campo um chunk usa para nascer: a atual ou uma em preparo já
   * com a `Mundo` feita (o campo dela já recebeu os selos: `construir.mundo`).
   */
  private fonte(cx: number, cz: number): FonteChunk | null {
    const { gerente, cena } = this.deps;
    if (dentro(gerente.origem, cx, cz)) return { mapa: gerente.mapa, vegetacao: cena.vegetacao };
    for (const j of this.janelas.values()) {
      if (j.dados && j.mundo && dentro(j.origem, cx, cz)) return { mapa: j.dados.mapa, vegetacao: j.dados.vegetacao };
    }
    return null;
  }

  /** Entrega à cena os dados de chunk guardados que já têm onde nascer. */
  private entregarDados(): void {
    if (!this.dadosChunk.size) return;
    const { gerente, cena } = this.deps;
    for (const [k, e] of this.dadosChunk) {
      const fonte = this.fonte(e.cx, e.cz);
      if (!fonte) {
        // Sem janela que o cubra agora (o alvo mudou com o pedido em voo): o
        // dado fica enquanto o chunk está perto (a janela atual mais
        // `ANEL_GUARDA` chunks: W1 e W2 nascem ali) ou numa janela em preparo.
        if (!dentro(gerente.origem, e.cx, e.cz, ANEL_GUARDA) && !this.numaJanela(e.cx, e.cz)) {
          this.dadosChunk.delete(k);
          this.protecaoSuja = true;
        }
        continue;
      }
      cena.garantirChunk(e.cx, e.cz, fonte, e.dados);
      this.dadosChunk.delete(k);
      this.protecaoSuja = true;
    }
  }

  /** O chunk é de alguma janela em preparo? */
  private numaJanela(cx: number, cz: number): boolean {
    for (const j of this.janelas.values()) if (dentro(j.origem, cx, cz)) return true;
    return false;
  }

  /**
   * Uma etapa da fase `dados` da janela: Mundo, Superfície, água, extras e o
   * conteúdo da cena (com os 25 chunks garantidos no cache; os sem dados
   * esperam). Devolve `false` se não havia o que fazer.
   */
  private etapaDados(j: JanelaFila<C>): EtapaStreaming | null {
    const { construir, cena } = this.deps;
    const d = j.dados;
    if (!d || j.conteudo) return null;
    const t = this.agora();
    let etapa: EtapaStreaming;
    if (!j.mundo) {
      etapa = 'prep_mundo';
      j.mundo = construir.mundo(d.mapa, d.vegetacao);
    } else if (!j.superficie) {
      etapa = 'prep_superficie';
      j.superficie = construir.superficie(d.mapa, d.vegetacao, d.estatico);
    } else if (!j.agua) {
      etapa = 'prep_agua';
      j.agua = construir.agua(d.mapa, d.estatico);
    } else if (construir.extras && !j.extrasFeito) {
      etapa = 'prep_extras';
      j.extras = construir.extras(d.mapa, d.vegetacao, d.estatico);
      j.extrasFeito = true;
    } else {
      etapa = 'prep_preparar';
      this.entregarDados();
      const fonte = { mapa: d.mapa, vegetacao: d.vegetacao };
      for (const [cx, cz] of chunksDeOrigem(j.origem[0], j.origem[1])) cena.garantirChunk(cx, cz, fonte);
      j.conteudo = cena.preparar(d.mapa, j.mundo, { vegetacao: d.vegetacao, gramaChunks: [] });
    }
    // Registro detalhado (`registro_desempenho`): uma etapa `prep_*` por passo.
    this.deps.medir?.(etapa, this.agora() - t);
    return etapa;
  }

  /** A próxima etapa da fase `dados` da janela (a mesma ordem de `etapaDados`). */
  private proximaEtapaDados(j: JanelaFila<C>): EtapaStreaming | null {
    if (!j.dados || j.conteudo) return null;
    if (!j.mundo) return 'prep_mundo';
    if (!j.superficie) return 'prep_superficie';
    if (!j.agua) return 'prep_agua';
    if (this.deps.construir.extras && !j.extrasFeito) return 'prep_extras';
    return 'prep_preparar';
  }

  /** L7: estimativa (ms, média móvel) da próxima etapa da fase `dados`; 0 sem medida. */
  private estimativaDados(j: JanelaFila<C>): number {
    const e = this.proximaEtapaDados(j);
    return e ? this.estimativas.get(e) ?? 0 : 0;
  }

  /** Quantos chunks da janela a troca exige montados (os que a câmera vê ou vai ver logo). */
  private necessarios(j: { origem: readonly [number, number] }): number {
    const peg = this.peg;
    const cx0 = Math.floor(j.origem[0] / TAMANHO_CHUNK);
    const cz0 = Math.floor(j.origem[1] / TAMANHO_CHUNK);
    let n = 0;
    for (let z = 0; z < CHUNKS_JANELA; z++) {
      for (let x = 0; x < CHUNKS_JANELA; x++) {
        if (!peg || chunkCruza(cx0 + x, cz0 + z, peg, MARGEM_NECESSARIA)) n++;
      }
    }
    return n;
  }

  /** Pronta para trocar: trabalhos da janela feitos e os necessários montados (o laço não cria listas). */
  private pronta(j: JanelaFila<C>): boolean {
    if (!j.conteudo || !j.conteudo.janelaPronta) return false;
    const { cena } = this.deps;
    const peg = this.peg;
    const cx0 = Math.floor(j.origem[0] / TAMANHO_CHUNK);
    const cz0 = Math.floor(j.origem[1] / TAMANHO_CHUNK);
    for (let z = 0; z < CHUNKS_JANELA; z++) {
      for (let x = 0; x < CHUNKS_JANELA; x++) {
        const cx = cx0 + x;
        const cz = cz0 + z;
        if (peg && !chunkCruza(cx, cz, peg, MARGEM_NECESSARIA)) continue;
        if (!cena.chunkMontado(cx, cz)) return false;
      }
    }
    return true;
  }

  private fase(j: JanelaFila<C>): FasePrefetch {
    if (!j.dados) return 'pedido';
    if (!j.conteudo) return 'dados';
    return this.pronta(j) ? 'pronto' : 'cena';
  }

  /**
   * Os chunks a montar, por urgência: os da atual e de W1 antes dos de W2.
   * Chunk na fila de refeitos de uma cratera não entra (o refeito o troca; o
   * velho montado seria trabalho jogado fora). Devolve uma lista reaproveitada.
   */
  private ordemMontagem(janelas: ReadonlyArray<JanelaFila<C>>): Array<[number, number]> {
    const { cena, gerente } = this.deps;
    const cand = this.candMontagem.comecar().somar(gerente.origem, 0);
    for (let i = 0; i < janelas.length; i++) cand.somar(janelas[i].origem, i === 0 ? 0 : 1);
    cand.terminar();
    const idx = this.bufIdx;
    const prio = this.bufPrio;
    const out = this.bufOrdem;
    idx.length = 0;
    out.length = 0;
    for (let i = 0; i < cand.tamanho; i++) {
      const cx = cand.cx[i];
      const cz = cand.cz[i];
      if (cena.chunkMontado(cx, cz) || !cena.chunkTemDados(cx, cz) || cena.refeitoPendente(cx, cz)) continue;
      prio[i] = this.prioridade(cx, cz);
      idx.push(i);
    }
    if (!idx.length) return out;
    const grupo = cand.grupo;
    // Estável: no empate, a ordem das janelas.
    if (idx.length > 1) idx.sort((a, b) => grupo[a] - grupo[b] || prio[a] - prio[b] || a - b);
    for (const i of idx) out.push([cand.cx[i], cand.cz[i]]);
    return out;
  }

  /** Jobs dos chunks de `ordem` no orçamento (`obrigatorio`: pelo menos um). Devolve quantos. */
  private passo(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>, obrigatorio: boolean, janela?: JanelaFila<C>): number {
    const { cena, log } = this.deps;
    const t = this.agora();
    const jobs = cena.passoChunks(Math.max(0, orcamentoMs), ordem, obrigatorio);
    const ms = this.agora() - t;
    this.deps.medir?.('prep_passo', ms);
    if (cena.picoPasso) this.deps.medirPico?.('prep_passo', cena.picoPasso);
    if (janela) janela.msCena += ms;
    if (ms > LIMIAR_TAREFA_MS) log.info('GALAPAGO_TAREFA', { onde: 'passo', ms: Number(ms.toFixed(1)), jobs });
    return jobs;
  }

  /**
   * B115: com o Worker atrasado, o primeiro chunk sem dados que a câmera alcança logo, da janela atual ou da pendente (a
   * troca que já devia ter saído é atraso, sem olhar o relógio).
   */
  private plantarCedo(): void {
    const voo = this.emVooJanela, peg = this.peg, pendente = this._janelaPendente;
    if (voo && this.agora() - voo.enviadoEm > WORKER_ATRASADO_MS) this.workerAtrasado = true;
    if (!peg || (this.temWorker && !pendente && !(voo && this.workerAtrasado))) return;
    const { cena, gerente } = this.deps, atrasado = this.workerAtrasado || !this.temWorker;
    let melhor = Infinity;
    for (const [ox, oz] of pendente ? [gerente.origem, [pendente.origemX, pendente.origemZ]] : [gerente.origem]) {
      const cx0 = Math.floor(ox / TAMANHO_CHUNK), cz0 = Math.floor(oz / TAMANHO_CHUNK);
      for (let z = cz0; z < cz0 + CHUNKS_JANELA; z++) for (let x = cx0; x < cx0 + CHUNKS_JANELA; x++) {
        if (!chunkCruza(x, z, peg, MARGEM_PLANTIO) || cena.chunkTemDados(x, z) || cena.refeitoPendente(x, z) || cena.plantioEspera(x, z)) continue;
        const d = this.prioridade(x, z), fonte = d < melhor ? this.fonte(x, z) : null;
        if (!fonte) continue;
        melhor = d;
        this.aPlantar = { chunk: [x, z], fonte, sobra: !atrasado || !chunkCruza(x, z, peg, MARGEM_NECESSARIA) };
      }
    }
  }

  /** B115: um pedaço do plantio de `aPlantar`; com a grama feita, ele passa a `urgente`. */
  private plantar(orcamentoMs: number): void {
    const p = this.aPlantar;
    if (!p || orcamentoMs <= 0) return;
    const { cena } = this.deps, t = this.agora();
    if (cena.plantarAntes(p.chunk[0], p.chunk[1], p.fonte, orcamentoMs)) {
      this.urgente = p.chunk;
      this.aPlantar = null;
    }
    this.deps.medir?.('prep_passo', this.agora() - t);
    if (cena.picoPasso) this.deps.medirPico?.('prep_passo', cena.picoPasso);
  }

  /** O chunk urgente (DO1, B115), a fase `dados` (W1 antes de W2), trabalhos da janela e jobs de chunk, no orçamento. */
  private montar(): void {
    const { cena, log, gerente } = this.deps;
    // DS20: o quadro da troca já tem o trabalho dela; a obra da janela seguinte recomeça no próximo.
    const trocou = this.trocouNoQuadro;
    this.trocouNoQuadro = false;
    if (trocou && !this.salto && this.urgente === null) {
      // B115: o plantio que já falta pouco para a tela não para.
      if (this.aPlantar?.sobra === false) this.plantar(PREFETCH_ORCAMENTO_MS);
      return;
    }
    const t0 = this.agora();
    // DO1: no salto o jogo está parado e nada é desenhado: o quadro é da montagem. B115: com o corpo parado na borda, ou com
    // um chunk sem dados a menos de meio segundo da tela, o que não couber agora travaria um quadro inteiro logo depois.
    const apertado = this.aPlantar?.sobra === false;
    const orcamento = this.salto || this.bordaDesde !== null || apertado ? ORCAMENTO_SALTO_MS : PREFETCH_ORCAMENTO_MS;
    // O que o orçamento ganhou é do plantio; o resto segue como sempre, para o chunk com dados e a janela seguinte não pararem.
    if (apertado) this.plantar(orcamento - PREFETCH_ORCAMENTO_MS);
    let fez = false;
    if (this.urgente !== null && this.passo(orcamento - (this.agora() - t0), [this.urgente], true) > 0) fez = true;
    // L7: a etapa seguinte só roda se a estimativa dela cabe no que resta.
    const resta = (estimativa = 0): boolean => !fez || this.agora() - t0 + estimativa < orcamento;
    const janelas = this.ordemJanelas();
    for (const j of janelas) {
      while (j.dados && !j.conteudo && resta(this.estimativaDados(j))) {
        const t = this.agora();
        const etapa = this.etapaDados(j);
        const ms = this.agora() - t;
        if (etapa) {
          const e = this.estimativas.get(etapa);
          this.estimativas.set(etapa, e === undefined ? ms : e + (ms - e) * 0.3);
        }
        j.msDados += ms;
        fez = true;
      }
      // A fase `dados` da seguinte só começa depois da desta.
      if (!j.conteudo) break;
    }
    for (const j of janelas) {
      while (j.conteudo && !j.conteudo.janelaPronta && resta()) {
        j.conteudo.passoJanela();
        fez = true;
      }
    }
    if (resta()) {
      const ordem = this.ordemMontagem(janelas);
      if (ordem.length && this.passo(orcamento - (this.agora() - t0), ordem, !fez, janelas[0]) > 0) fez = true;
    }
    if (this.aPlantar) {
      const t = this.agora();
      this.plantar(orcamento - (t - t0));
      // O pedaço que acabou agora já foi o trabalho do quadro; o que já estava plantado começa, por maior que seja o job.
      if (this.urgente !== null) this.passo(orcamento - (this.agora() - t0), [this.urgente], !fez && this.agora() - t < 1);
    }
    for (const j of janelas) {
      if (j.prontaLogada || !this.pronta(j)) continue;
      j.prontaLogada = true;
      const atual = gerente.mapa.origem;
      log.info('GALAPAGO_PREFETCH', {
        origem: j.origem,
        atual: [atual[0], atual[1]],
        fila: true,
        workerMs: Number(j.workerMs.toFixed(1)),
        dadosMs: Number(j.msDados.toFixed(1)),
        cenaMs: Number(j.msCena.toFixed(1)),
        necessarios: this.necessarios(j),
        montados: chunksDeOrigem(j.origem[0], j.origem[1]).filter(([cx, cz]) => cena.chunkMontado(cx, cz)).length,
        totalMs: Number((this.agora() - j.criadaEm).toFixed(1)),
      });
    }
  }

  /**
   * O chunk da janela ATUAL que a pegada cruza e não está montado: primeiro os
   * da tela, depois o mais perto do corpo. Na folga da pegada ele passa à frente na montagem, no orçamento do quadro: com os
   * dados do Worker (DO1) ou, sem eles, com a grama plantada aqui (B115), que é o que mais demora e, inteira num quadro, travava
   * o jogo por segundos. O que o Worker mandar enquanto ela não acaba ainda vale.
   * ÚLTIMO RECURSO (item 4): na tela, o que falta dele é calculado agora, no máximo um por quadro.
   */
  private ultimoRecurso(): void {
    this.urgente = null;
    this.aPlantar = null;
    const peg = this.peg;
    if (!peg || this.salto) return;
    const { gerente, cena, log } = this.deps;
    const [ox, oz] = gerente.origem;
    // Sem lista de candidatos: roda todo quadro e quase sempre não acha nada.
    const cx0 = Math.floor(ox / TAMANHO_CHUNK);
    const cz0 = Math.floor(oz / TAMANHO_CHUNK);
    let cx = 0;
    let cz = 0;
    let melhorD = Infinity;
    const tela = this.deps.tela?.() ?? null;
    const naTela = (x: number, z: number): boolean => tela !== null && chunkCruza(x, z, tela);
    for (let z = 0; z < CHUNKS_JANELA; z++) {
      for (let x = 0; x < CHUNKS_JANELA; x++) {
        const ix = cx0 + x;
        const iz = cz0 + z;
        if (!chunkCruza(ix, iz, peg) || cena.chunkMontado(ix, iz)) continue;
        // B115: na folga, o que espera o Worker da montanha não segura os outros.
        if (!naTela(ix, iz) && !cena.chunkTemDados(ix, iz) && !this.dadosChunk.has(chaveChunk(ix, iz)) && !cena.refeitoPendente(ix, iz) && cena.plantioEspera(ix, iz)) continue;
        // O que aparece na tela vem antes de qualquer um da folga, por mais perto que este esteja.
        const d = distanciaDoChunk(ix, iz, this.corpoX, this.corpoZ, this.corpoX, this.corpoZ) + (naTela(ix, iz) ? 0 : 1e6);
        if (d < melhorD) {
          melhorD = d;
          cx = ix;
          cz = iz;
        }
      }
    }
    if (melhorD === Infinity) {
      this.semDados = null;
      this.plantarCedo();
      return;
    }
    const fonte = { mapa: gerente.mapa, vegetacao: cena.vegetacao };
    const guardado = this.dadosChunk.get(chaveChunk(cx, cz));
    if (guardado) {
      cena.garantirChunk(cx, cz, fonte, guardado.dados);
      this.dadosChunk.delete(chaveChunk(cx, cz));
      this.protecaoSuja = true;
    }
    const comDados = cena.chunkTemDados(cx, cz);
    const aparece = naTela(cx, cz);
    if (!aparece && !cena.refeitoPendente(cx, cz)) {
      this.semDados = null;
      if (comDados) this.urgente = [cx, cz];
      else this.aPlantar = { chunk: [cx, cz], fonte, sobra: false };
      return;
    }
    if (!comDados && this.temWorker && !aparece) {
      const chave = chaveChunk(cx, cz);
      if (this.semDados?.chave !== chave) this.semDados = { chave, desde: this.agora() };
      if (this.agora() - this.semDados.desde <= ESPERA_CHUNK_MS) return;
    }
    const t = this.agora();
    cena.montarChunkJa(cx, cz, fonte);
    const ms = this.agora() - t;
    // L7: no registro detalhado, etapa própria (antes somava em prep_passo e
    // não dava para separar do passo da fila).
    this.deps.medir?.('prep_ultimo', ms);
    if (cena.picoPasso) this.deps.medirPico?.('prep_ultimo', cena.picoPasso);
    log.info('GALAPAGO_CHUNK_SINC', { chunk: [cx, cz], ms: Number(ms.toFixed(1)), dados: comDados });
  }

  /** O pedido passou do prazo, e a página, se esteve parada, já teve quadros e tempo para ler a resposta. */
  private semResposta(voo: PedidoJanela | null): voo is PedidoJanela {
    if (!voo || this.agora() - voo.enviadoEm <= PREFETCH_VIGIA_MS) return false;
    const v = (voo.vencido ??= { quadros: 0, desde: this.agora() });
    v.quadros++;
    return v.quadros > PREFETCH_VIGIA_QUADROS && this.agora() - v.desde >= PREFETCH_VIGIA_FOLGA_MS;
  }

  /** A fila por chunk, um pouco por quadro (depois de `atualizarJanela`). */
  atualizarPrefetch(): void {
    const { log } = this.deps;
    const t0 = this.agora();
    this.lerQuadro();
    this.verSelos();
    this.ultimoRecurso();
    const voo = this.emVooJanela;
    if (this.semResposta(voo)) {
      // Worker travado/perdido: solta o pedido. B21: se ele ainda está na fila
      // do Worker, nada sai até ele responder (a resposta, mesmo atrasada, serve).
      log.aviso('GALAPAGO_PREFETCH_ERRO', 'pedido sem resposta em 15 s');
      if (this._emVoo > 0) this._vigiaEstourou = true;
      if (voo.janela) {
        const j = this.janelas.get(chaveOrigem(voo.origem));
        if (j && !j.dados) j.pedida = false;
      }
      this.emVooJanela = null;
      this.protecaoSuja = true;
    }
    const vooS = this.emVooSocorro;
    if (this.semResposta(vooS)) {
      // AC18: o socorro travou: sai de vez (a fila continua com o dela).
      this.socorroFalhou = true;
      this.socorro?.encerrar();
      this.socorro = null;
      this.soltarSocorro();
      log.aviso('GALAPAGO_SOCORRO', { erro: 'pedido sem resposta em 15 s' });
    }
    this.manterJanelas();
    this.proteger();
    this.entregarDados();
    this.escalonar();
    this.escalonarSocorro();
    // No quadro da troca, uma volta só.
    const trocou = this.trocouNoQuadro, agora = (): number => this.agora(), montar = (): void => this.montar();
    const custou = ORCAMENTO.volta(agora, montar);
    if (!trocou) ORCAMENTO.outra(agora, montar, custou);
    const ms = this.agora() - t0;
    if (ms > LIMIAR_TAREFA_MS) log.info('GALAPAGO_TAREFA', { onde: 'prefetch_frame', ms: Number(ms.toFixed(1)) });
  }

  // --- troca ------------------------------------------------------------------

  private executarFatias(): void {
    while (this.fatias.length) this.fatias.shift()!();
  }

  /** Troca pela janela preparada (os chunks que faltam terminam depois). */
  private trocar(j: JanelaFila<C>, inicioTroca: number, forcada: boolean): void {
    const { gerente, cena, efeitos, log } = this.deps;
    const dados = j.dados!;
    const nova = dados.mapa;
    const vegetacao = dados.vegetacao;
    const conteudo = j.conteudo!;
    const [dx, dz] = gerente.deslocamento;
    const salto = this.foraDaMundo();
    // AC18: quanto o corpo esperou na borda da `Mundo` por esta janela.
    const espera = this.bordaDesde !== null ? Math.round(inicioTroca - this.bordaDesde) : 0;
    this.bordaDesde = null;
    this.executarFatias();

    const tRebase = this.agora();
    efeitos.rebasear(dx, dz);
    const origemMundo = { x: nova.origem[0], y: nova.origem[1] };
    efeitos.trocarJanela({ origem: origemMundo, mundo: j.mundo!, mapa: nova, superficie: j.superficie!, agua: j.agua! });
    const msRebase = this.agora() - tRebase;
    const tAlvos = this.agora();
    efeitos.refazerAlvos(nova, vegetacao);
    const msAlvos = this.agora() - tAlvos;
    const tCena = this.agora();
    cena.aplicar(conteudo);
    const msCena = this.agora() - tCena;
    // Registro detalhado: troca_rebase inclui a troca dos ponteiros e a herança.
    this.deps.medir?.('troca_rebase', msRebase);
    this.deps.medir?.('troca_alvos', msAlvos);
    this.deps.medir?.('troca_cena', msCena);
    this.janelas.delete(j.chave);
    this.protecaoSuja = true;
    this._janelaPendente = null;
    this._deslocamentos++;
    this.trocouNoQuadro = true;
    this.desdeATroca = 0;
    const faltando = chunksDeOrigem(nova.origem[0], nova.origem[1]).filter(([cx, cz]) => !cena.chunkMontado(cx, cz)).length;
    const corpo = this.deps.corpo();
    const corpoLog = [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))];
    const alvos = this.deps.contarAlvos();
    let msCopas = 0;
    // Registro detalhado: troca_copas no quadro em que copas e URL rodam (os
    // quadros seguintes ao da troca).
    const copas = (): void => {
      const t = this.agora();
      efeitos.definirCopas(vegetacao, j.extras);
      const ms = this.agora() - t;
      msCopas += ms;
      this.deps.medir?.('troca_copas', ms);
    };
    const url = (): void => {
      const t = this.agora();
      efeitos.atualizarUrl();
      const ms = this.agora() - t;
      msCopas += ms;
      this.deps.medir?.('troca_copas', ms);
    };
    // No quadro da troca: rebase, ponteiros, alvos e cena (e o registro curto).
    const msTotal = this.agora() - inicioTroca;
    this._ultimoShiftMs = msTotal;
    efeitos.registrarShift({
      origem: [nova.origem[0], nova.origem[1]],
      ms: Number(msTotal.toFixed(1)),
      prefetch: true,
      adiado: false,
      worker: Math.round(j.workerMs),
      cena: Number(j.msCena.toFixed(1)),
      sim: Number(j.msDados.toFixed(1)),
      ...(j.cloneMs !== null ? { clone: Number(j.cloneMs.toFixed(1)) } : {}),
      faltando,
      ...(forcada ? { forcada: true } : {}),
      ...(espera > 0 ? { espera } : {}),
      ...(salto ? { salto } : {}),
    });
    const logJanela = (): void => {
      log.info('GALAPAGO_JANELA', {
        origem: origemMundo,
        deslocamento: [dx, dz],
        corpo: corpoLog,
        alvos,
        ms: Number(msTotal.toFixed(1)),
        prefetch: true,
        fila: true,
        ...(forcada ? { forcada: true } : {}),
        ...(espera > 0 ? { espera } : {}),
        faltando,
        prefetchMs: {
          worker: Number(j.workerMs.toFixed(1)),
          dados: Number(j.msDados.toFixed(1)),
          cena: Number(j.msCena.toFixed(1)),
          preparo: Number((inicioTroca - j.criadaEm).toFixed(1)),
        },
        etapas: {
          rebase: Number(msRebase.toFixed(1)),
          alvos: Number(msAlvos.toFixed(1)),
          cena: Number(msCena.toFixed(1)),
          copas: Number(msCopas.toFixed(1)),
        },
      });
    };
    this.fatias.push(copas, url, logJanela);
  }

  /**
   * AC18: espera mais um quadro na borda da `Mundo`? Sim enquanto a janela
   * pendente não tem a fase `dados` e os trabalhos dela feitos e ainda há o
   * que esperar (dados em voo, ou já aqui e andando), até `ESPERA_BORDA_MS`.
   * Não: troca forçada (os chunks que faltam pelo último recurso) ou, sem
   * dados nem pedido, o síncrono de antes.
   */
  private esperarNaBorda(j: JanelaFila<C> | undefined): boolean {
    const agora = this.agora();
    if (this.bordaDesde === null) {
      this.bordaDesde = agora;
      this.deps.log.info('GALAPAGO_ESPERA_BORDA', {
        origem: j?.origem ?? null,
        fase: j ? this.fase(j) : null,
        socorro: this.emVooSocorro !== null,
      });
    }
    // R47: enquanto o plano da montanha não chega, o prazo nem começa.
    const p = this._janelaPendente;
    if (p && this.deps.falta?.([p.origemX, p.origemZ])) {
      this.bordaDesde = agora;
      return true;
    }
    // DO1: no salto a troca sai pronta (`pronta`, antes daqui), com os chunks que a câmera vê.
    if (this.salto) return true;
    if (agora - this.bordaDesde > ESPERA_BORDA_MS) return false;
    if (!j) return this.porta !== null && !this._workerFalhou;
    // DO1: com Worker, espera também os chunks que a câmera vê (sem eles a troca os calcularia no quadro).
    if (j.dados) return this.temWorker && this.peg ? !this.pronta(j) : !(j.conteudo && j.conteudo.janelaPronta);
    const mesma = (v: PedidoJanela | null): boolean =>
      v !== null && v.janela && v.origem[0] === j.origem[0] && v.origem[1] === j.origem[1];
    if (mesma(this.emVooSocorro) || mesma(this.emVooJanela)) return true;
    // Pedida e sem resposta ainda (o pedido da fila pode estar atrás de outro): espera.
    return j.pedida ? this.porta !== null && !this._workerFalhou : this.socorro !== null || this.porta !== null;
  }

  /** Termina AGORA a fase `dados` e os trabalhos da janela (troca na borda da `Mundo`). */
  private completarJa(j: JanelaFila<C>): void {
    while (!j.conteudo && this.etapaDados(j)) {
      // uma etapa por volta
    }
    while (j.conteudo && !j.conteudo.janelaPronta) j.conteudo.passoJanela();
  }

  /** DS37: a janela pronta pode esperar a troca anterior assentar? Só com a tela dentro da de agora: nenhum chão falta. */
  private esperaATrocaAnterior(): boolean {
    if (this.desdeATroca >= QUADROS_ENTRE_TROCAS || !this.peg) return false;
    const tela = this.deps.tela?.();
    if (!tela) return false;
    const [x0, z0] = this.deps.gerente.origem, f = FOLGA_ENTRE_TROCAS;
    return tela.x0 >= x0 + f && tela.z0 >= z0 + f && tela.x1 <= x0 + LARGURA_JANELA - f && tela.z1 <= z0 + ALTURA_JANELA - f;
  }

  atualizarJanela(): void {
    const { gerente, cena, construir, efeitos, log } = this.deps;
    this.desdeATroca++;
    // Troca fatiada: um efeito da troca anterior por quadro.
    if (this.fatias.length) this.fatias.shift()!();
    const inicioTroca = this.agora();
    const pos = this.deps.corpo();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    const prevista = gerente.prever(localX, localZ, this.margem);
    if (!prevista.mudou) {
      this._janelaPendente = null;
      this.bordaDesde = null;
      return;
    }
    this.peg = this.deps.pegada?.() ?? null;
    const chave = chaveOrigem([prevista.origemX, prevista.origemZ]);
    const j = this.janelas.get(chave);
    if (j && this.pronta(j) && this.esperaATrocaAnterior() && !naBordaDaMundo(localX, localZ)) {
      // Pendente, ela segue como alvo: senão a fila mira outra e a descarta pronta.
      this._janelaPendente = { origemX: prevista.origemX, origemZ: prevista.origemZ };
      return;
    }
    if (j && this.pronta(j) && j.dados && gerente.aplicarPrevisto(j.dados.mapa, localX, localZ, this.margem)) {
      this.trocar(j, inicioTroca, false);
      return;
    }

    // Sem a janela pronta: adia (a `Mundo` atual ainda cobre o corpo).
    if (
      !this._janelaPendente ||
      this._janelaPendente.origemX !== prevista.origemX ||
      this._janelaPendente.origemZ !== prevista.origemZ
    ) {
      // DO1: outro salto no meio do primeiro ganha o prazo inteiro.
      if (this.foraDaMundo()) this.bordaDesde = null;
      this._janelaPendente = { origemX: prevista.origemX, origemZ: prevista.origemZ };
      this._adiamentos++;
      efeitos.registrarShift({
        origem: [prevista.origemX, prevista.origemZ],
        ms: 0,
        prefetch: false,
        adiado: true,
        pref: j ? this.fase(j) : null,
      });
    }
    if (!naBordaDaMundo(localX, localZ)) {
      this.bordaDesde = null;
      return;
    }
    // AC18: na borda da `Mundo` sem a janela pronta, o corpo espera ali (a
    // `Mundo` atual acaba) enquanto os dados chegam (a fila ou o socorro) e a
    // fase `dados` e os trabalhos da janela andam no orçamento do quadro.
    if (this.esperarNaBorda(j)) return;

    // Na borda da `Mundo` com os dados da janela pendente: termina a janela no
    // quadro e TROCA; os chunks necessários que faltam vêm pelo último recurso.
    if (j && j.dados) {
      this.completarJa(j);
      if (j.conteudo && gerente.aplicarPrevisto(j.dados.mapa, localX, localZ, this.margem)) {
        this.trocar(j, inicioTroca, true);
        return;
      }
    }

    // --- fallback síncrono: nem os dados da janela pendente existem ----------
    // RV1: quanto o corpo esperou na borda antes de cair aqui (0: não esperou).
    const espera = this.bordaDesde !== null ? Math.round(inicioTroca - this.bordaDesde) : 0;
    this.bordaDesde = null;
    this.executarFatias();
    if (!gerente.atualizar(localX, localZ, this.margem)) return;
    const msGerente = this.agora() - inicioTroca;
    const [dx, dz] = gerente.deslocamento;
    const nova = gerente.mapa;
    const tVegetacao = this.agora();
    const vegetacao = construir.vegetacao(nova);
    const msVegetacao = this.agora() - tVegetacao;
    const tMundo = this.agora();
    const novoMundo = construir.mundo(nova, vegetacao);
    const msMundo = this.agora() - tMundo;
    const tRebase = this.agora();
    efeitos.rebasear(dx, dz);
    const msRebase = this.agora() - tRebase;
    const tSuperficie = this.agora();
    const superficie = construir.superficie(nova, vegetacao);
    const msSuperficie = this.agora() - tSuperficie;
    const tAgua = this.agora();
    const agua = construir.agua(nova);
    const msAgua = this.agora() - tAgua;
    const origemMundo = { x: nova.origem[0], y: nova.origem[1] };
    efeitos.trocarJanela({ origem: origemMundo, mundo: novoMundo, mapa: nova, superficie, agua });
    const tAlvos = this.agora();
    efeitos.refazerAlvos(nova, vegetacao);
    const msAlvos = this.agora() - tAlvos;
    const tCena = this.agora();
    cena.atualizar(nova, novoMundo, vegetacao);
    const msCena = this.agora() - tCena;
    const tCopas = this.agora();
    efeitos.definirCopas(vegetacao);
    efeitos.atualizarUrl();
    const msCopas = this.agora() - tCopas;
    const medir = this.deps.medir;
    if (medir) {
      medir('troca_rebase', msRebase);
      medir('troca_alvos', msAlvos);
      medir('troca_cena', msCena);
      medir('troca_copas', msCopas);
      medir('sinc_mundo', msVegetacao + msMundo);
      medir('sinc_campos', msSuperficie + msAgua);
    }
    const msTotal = this.agora() - inicioTroca;
    this._ultimoShiftMs = msTotal;
    this._deslocamentos++;
    this._janelaPendente = null;
    efeitos.registrarShift({
      origem: [nova.origem[0], nova.origem[1]],
      ms: Number(msTotal.toFixed(1)),
      prefetch: false,
      adiado: false,
      // RV1: esperou na borda e mesmo assim caiu no síncrono (o pior caso).
      ...(espera > 0 ? { espera, sincAposEspera: true } : {}),
    });
    const corpo = this.deps.corpo();
    log.info('GALAPAGO_JANELA', {
      origem: origemMundo,
      deslocamento: [dx, dz],
      corpo: [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))],
      alvos: this.deps.contarAlvos(),
      ms: Number(msTotal.toFixed(1)),
      prefetch: false,
      fila: true,
      ...(espera > 0 ? { espera } : {}),
      msBruto: Number(msGerente.toFixed(1)),
      etapas: {
        janela: Number(msGerente.toFixed(1)),
        vegetacao: Number(msVegetacao.toFixed(1)),
        mundo: Number(msMundo.toFixed(1)),
        rebase: Number(msRebase.toFixed(1)),
        superficie: Number(msSuperficie.toFixed(1)),
        agua: Number(msAgua.toFixed(1)),
        alvos: Number(msAlvos.toFixed(1)),
        cena: Number(msCena.toFixed(1)),
        copas: Number(msCopas.toFixed(1)),
      },
      cena: cena.ultimaMedicao ?? null,
    });
    // A janela em preparo com a origem que acabou de virar a atual é duplicata.
    const duplicata = this.janelas.get(chaveOrigem([nova.origem[0], nova.origem[1]]));
    if (duplicata) this.removerJanela(duplicata);
  }
}

/** O chunk `(cx, cz)` está dentro da janela de canto `origem` (ampliada por `anel` chunks)? */
function dentro(origem: readonly [number, number], cx: number, cz: number, anel = 0): boolean {
  const x0 = cx * TAMANHO_CHUNK;
  const z0 = cz * TAMANHO_CHUNK;
  const f = anel * TAMANHO_CHUNK;
  return (
    x0 >= origem[0] - f &&
    z0 >= origem[1] - f &&
    x0 + TAMANHO_CHUNK <= origem[0] + LARGURA_JANELA + f &&
    z0 + TAMANHO_CHUNK <= origem[1] + ALTURA_JANELA + f
  );
}

/** O coordenador do streaming do jogo: a fila por chunk. */
export function novoCoordenador<C extends ConteudoFila>(deps: DepsFila<C>): CoordenadorStreaming {
  return new CoordenadorFila<C>(deps);
}
