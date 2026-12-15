/**
 * COORDENADOR DO STREAMING COM FILA POR CHUNK (L4, 2026-12-15).
 *
 * O coordenador de antes (`coordenador_janela`) preparava UMA janela-alvo por
 * vez: o pedido seguinte ao Worker só saía depois da troca (o Worker ficava
 * ocioso 20–51% no celular), e mudar o alvo jogava o preparo fora inteiro — a
 * troca caía no caminho síncrono (3–4,5 s de tela travada). Aqui:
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
 * 5. Último recurso: um chunk que a câmera vê e não está montado é montado
 *    inteiro no quadro (um por quadro). O caminho síncrono da janela inteira
 *    fica para quando nem os dados da janela pendente existem.
 * 6. Troca fatiada (`OTIM.trocaFatiada`): copas/fogo, URL e o log grande vão
 *    para os quadros seguintes.
 *
 * A interface pública é a do coordenador de antes (`CoordenadorStreaming`);
 * `novoCoordenador` escolhe um ou outro pela chave `OTIM.filaPorChunk`.
 */

import type { Agua } from './sim/agua';
import { ALTURA_JANELA, CHUNKS_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from './sim/mapa/campo';
import { direcaoMaisProxima, preverSequencia } from './sim/mapa/gerenciador';
import type { MapaGerado } from './sim/mapa/janela';
import type { DadosJanelaPreparados } from './sim/mapa/preparo';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import type { Mundo } from './sim/mundo';
import type { Superficie } from './sim/superficie';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { EstaticoJanela } from './sim/mapa/estatico_janela';
import type { ChunkMapa } from './sim/mapa/chunk';
import type { DadosDoChunk, FonteChunk } from './mundo_chunks';
import type { DadosChunks } from './prefetch_worker';
import { OTIM } from './otim';
import {
  CoordenadorJanela,
  LIMIAR_TAREFA_MS,
  MARGEM_SHIFT,
  PREFETCH_DISTANCIA,
  PREFETCH_FOLGA,
  PREFETCH_ORCAMENTO_MS,
  PREFETCH_VIGIA_MS,
  PX_CELULA,
  direcaoPeloMovimento,
  naBordaDaMundo,
  type CenaStreaming,
  type ConteudoPreparavel,
  type CoordenadorStreaming,
  type DepsCoordenador,
  type FasePrefetch,
  type JanelaEmPreparo,
  type PortaPreparo,
  type RespostaPreparo,
  type ResumoPrefetch,
} from './coordenador_janela';

/** Chunks por pedido de janela ao Worker (contíguos: a grama planta no retângulo que os envolve). */
export const LOTE_CHUNKS = 3;
/** Células além da pegada da câmera que a troca exige montadas. */
export const MARGEM_NECESSARIA = 8;
/**
 * Velocidade nominal (células por quadro, ~sprint a 60 Hz) para ORDENAR chunks
 * que a pegada não cruza andando: distância ÷ velocidade + penalidade.
 */
export const VEL_NOMINAL = 0.15;
/** Penalidade (quadros) do chunk que a pegada não cruza na trajetória atual. */
export const PENALIDADE_FORA = 600;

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
  passoChunks(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>): number;
  montarChunkJa(cx: number, cz: number, fonte: FonteChunk): void;
  guardarMapa(chunks: readonly ChunkMapa[]): void;
  protegerChunks(chaves: ReadonlySet<string>): void;
}

export interface DepsFila<C extends ConteudoFila> extends DepsCoordenador<C> {
  cena: CenaFila<C>;
  /**
   * O retângulo (células de MUNDO) que a câmera vê no chão, já ampliado pelo
   * `main`. Sem ele: prioridade pela distância ao corpo, troca com os 25
   * chunks montados e sem último recurso (o comportamento de antes).
   */
  pegada?(): Caixa | null;
}

/** Chave `cx,cz` (a mesma da cena). */
export const chaveChunk = (cx: number, cz: number): string => `${cx},${cz}`;
const chaveOrigem = (o: readonly [number, number]): string => `${o[0]},${o[1]}`;

/** Os 25 chunks da janela de canto `(ox, oz)`, em ordem z, x. */
export function chunksDeOrigem(ox: number, oz: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const cx0 = Math.floor(ox / TAMANHO_CHUNK);
  const cz0 = Math.floor(oz / TAMANHO_CHUNK);
  for (let z = 0; z < CHUNKS_JANELA; z++) for (let x = 0; x < CHUNKS_JANELA; x++) out.push([cx0 + x, cz0 + z]);
  return out;
}

/** A caixa (células de mundo) do chunk. */
export function caixaDoChunk(cx: number, cz: number): Caixa {
  return { x0: cx * TAMANHO_CHUNK, z0: cz * TAMANHO_CHUNK, x1: (cx + 1) * TAMANHO_CHUNK, z1: (cz + 1) * TAMANHO_CHUNK };
}

/** As caixas se cruzam (com `margem` células a mais na segunda)? */
export function cruza(a: Caixa, b: Caixa, margem = 0): boolean {
  return a.x0 < b.x1 + margem && a.x1 > b.x0 - margem && a.z0 < b.z1 + margem && a.z1 > b.z0 - margem;
}

/** Distância Chebyshev entre duas caixas (0 se se cruzam). */
export function distanciaChebyshev(a: Caixa, b: Caixa): number {
  const dx = Math.max(0, b.x0 - a.x1, a.x0 - b.x1);
  const dz = Math.max(0, b.z0 - a.z1, a.z0 - b.z1);
  return Math.max(dx, dz);
}

/**
 * Quando o retângulo `r`, andando com `(vx, vz)` por unidade de tempo, começa a
 * cruzar a caixa `b` (teste de lajes). 0 se já cruza; `Infinity` se nunca.
 */
export function tempoAteRetangulo(b: Caixa, r: Caixa, vx: number, vz: number): number {
  let entra = 0;
  let sai = Infinity;
  const eixo = (b0: number, b1: number, r0: number, r1: number, v: number): boolean => {
    if (Math.abs(v) < 1e-9) return r0 < b1 && r1 > b0;
    // r0 + v·t < b1 e r1 + v·t > b0
    const t1 = (b1 - r0) / v;
    const t2 = (b0 - r1) / v;
    entra = Math.max(entra, Math.min(t1, t2));
    sai = Math.min(sai, Math.max(t1, t2));
    return true;
  };
  if (!eixo(b.x0, b.x1, r.x0, r.x1, vx)) return Infinity;
  if (!eixo(b.z0, b.z1, r.z0, r.z1, vz)) return Infinity;
  return entra < sai ? entra : Infinity;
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
}

export class CoordenadorFila<C extends ConteudoFila> implements CoordenadorStreaming {
  private readonly deps: DepsFila<C>;
  private readonly margem: number;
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
  private _adiamentos = 0;
  private _deslocamentos = 0;
  private _ultimoShiftMs = 0;
  /** Chaves de W1 e W2 deste quadro. */
  private w1: string | null = null;
  private w2: string | null = null;
  /** O que sobrou da última troca (fatiada): um por quadro. */
  private readonly fatias: Array<() => void> = [];
  // Leitura do quadro para a prioridade.
  private peg: Caixa | null = null;
  private vx = 0;
  private vz = 0;
  private corpoX = 0;
  private corpoZ = 0;

  constructor(deps: DepsFila<C>) {
    this.deps = deps;
    this.margem = deps.margem ?? MARGEM_SHIFT;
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
    }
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
    const perfilFlora = this.deps.perfilFlora?.();
    this._emVoo++;
    this.porta.enviar({
      ...(perfilFlora ? { perfilFlora } : {}),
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
    if (this.emVooJanela && this.emVooJanela.id === r.id) this.emVooJanela = null;
    const d: DadosJanelaPreparados | undefined = r.dados ?? undefined;
    if (d?.mapa) {
      // Os dados da janela servem a quem tem a MESMA origem, qualquer que seja
      // o id (B21: a resposta atrasada de um vigia estourado ainda vale).
      const j = this.janelas.get(chaveOrigem(d.mapa.origem));
      if (j && !j.dados) {
        j.dados = { mapa: d.mapa, vegetacao: d.vegetacao, ...(d.estatico ? { estatico: d.estatico } : {}) };
        j.pedida = true;
        j.workerMs = r.ms;
        j.cloneMs = r.clone ?? null;
      }
    }
    const parte: DadosChunks | undefined = d ?? r.chunks;
    if (parte) this.guardarChunks(parte, meta?.selos ?? d?.mapa.edicoesGrama ?? 0);
    // O pedido seguinte sai agora, sem esperar a troca.
    this.escalonar();
    const msMsg = this.agora() - tMsg;
    if (msMsg > LIMIAR_TAREFA_MS) {
      this.deps.log.info('GALAPAGO_TAREFA', { onde: 'worker_msg', ms: Number(msMsg.toFixed(1)) });
    }
  }

  /** Separa a resposta por chunk e guarda o que a cena ainda não tem. */
  private guardarChunks(parte: DadosChunks, selos: number): void {
    const { cena } = this.deps;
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
      this.dadosChunk.set(k, e);
    }
  }

  /** O próximo pedido de janela ao Worker, se nenhum está em voo. */
  private escalonar(): void {
    if (!this.porta || this._workerFalhou || this.emVooJanela || this._vigiaEstourou) return;
    const j1 = this.w1 ? this.janelas.get(this.w1) : undefined;
    if (!j1) return;
    const j2 = this.w2 ? this.janelas.get(this.w2) : undefined;
    const atual = this.deps.gerente.origem;
    // 1. Os dados da janela W1 (com os chunks mais urgentes dela).
    if (!j1.dados && !j1.pedida) {
      this.enviar(j1.origem, true, this.lote(this.faltandoEm([j1.origem]), j1.origem));
      return;
    }
    if (!OTIM.dadosW2Antes) {
      // 2. Os chunks mais urgentes de W1 (e da atual, depois de uma troca forçada).
      const grupoA = this.faltandoEm([j1.origem, atual]);
      if (grupoA.length) {
        const [cx, cz] = grupoA[0];
        const origem = dentro(j1.origem, cx, cz) ? j1.origem : atual;
        this.enviar(origem, false, this.lote(grupoA, origem));
        return;
      }
      // 3. W2 só depois de W1 inteira guardada ou pedida.
      if (!j2) return;
      if (!j2.dados && !j2.pedida) {
        this.enviar(j2.origem, true, this.lote(this.faltandoEm([j2.origem]), j2.origem));
        return;
      }
      const grupoB = this.faltandoEm([j2.origem]);
      if (grupoB.length) this.enviar(j2.origem, false, this.lote(grupoB, j2.origem));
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
    if (j2 && !j2.dados && !j2.pedida) {
      this.enviar(j2.origem, true, []);
      return;
    }
    const grupoA = this.faltandoEm([j1.origem, atual]);
    if (grupoA.length) {
      const [cx, cz] = grupoA[0];
      const origem = dentro(j1.origem, cx, cz) ? j1.origem : atual;
      this.enviar(origem, false, this.lote(grupoA, origem));
      return;
    }
    if (!j2) return;
    const grupoB = this.faltandoEm([j2.origem]);
    if (grupoB.length) this.enviar(j2.origem, false, this.lote(grupoB, j2.origem));
  }

  /** Chunks das janelas dadas sem dados (nem guardados, nem em voo, nem na cena), por urgência. */
  private faltandoEm(origens: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
    const { cena } = this.deps;
    const vistos = new Set<string>();
    const lista: Array<{ c: [number, number]; p: number; i: number }> = [];
    for (const o of origens) {
      for (const c of chunksDeOrigem(o[0], o[1])) {
        const k = chaveChunk(c[0], c[1]);
        if (vistos.has(k)) continue;
        vistos.add(k);
        if (this.dadosChunk.has(k) || this.emVooJanela?.chaves.has(k) || cena.chunkTemDados(c[0], c[1])) continue;
        lista.push({ c, p: this.prioridade(c[0], c[1]), i: lista.length });
      }
    }
    // Empate: a ordem das janelas (W1 primeiro).
    lista.sort((a, b) => a.p - b.p || a.i - b.i);
    return lista.map((x) => x.c);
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
    const perfilFlora = this.deps.perfilFlora?.();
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
    this.pedidosJanela.set(id, meta);
    if (janela) {
      const j = this.janelas.get(chaveOrigem(origem));
      if (j) j.pedida = true;
    }
    this._emVoo++;
    this.porta.enviar({
      ...(perfilFlora ? { perfilFlora } : {}),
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
    const b = caixaDoChunk(cx, cz);
    if (this.peg) {
      const t = tempoAteRetangulo(b, this.peg, this.vx, this.vz);
      return Number.isFinite(t) ? t : distanciaChebyshev(b, this.peg) / VEL_NOMINAL + PENALIDADE_FORA;
    }
    const p = { x0: this.corpoX, z0: this.corpoZ, x1: this.corpoX, z1: this.corpoZ };
    return distanciaChebyshev(b, p) / VEL_NOMINAL;
  }

  /** Lê o quadro: corpo, velocidade, pegada, W1 e W2. */
  private lerQuadro(): void {
    const { gerente } = this.deps;
    const pos = this.deps.corpo();
    const anterior = this.deps.corpoAnterior();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    const dir = { x: (pos.x - anterior.x) / PX_CELULA, z: (pos.y - anterior.y) / PX_CELULA };
    const [ox, oz] = gerente.origem;
    this.vx = dir.x;
    this.vz = dir.z;
    this.corpoX = ox + localX;
    this.corpoZ = oz + localZ;
    this.peg = this.deps.pegada?.() ?? null;
    const parado = Math.hypot(dir.x, dir.z) < 1e-4;
    const direcao = parado
      ? direcaoMaisProxima(ox, oz, localX, localZ, this.margem, PREFETCH_DISTANCIA)
      : direcaoPeloMovimento(dir, localX, localZ, this.margem);
    const pendente = this._janelaPendente;
    const alvo = pendente
      ? { origem: [pendente.origemX, pendente.origemZ] as [number, number], dx: pendente.origemX - ox, dz: pendente.origemZ - oz }
      : gerente.aproximacao(localX, localZ, PREFETCH_DISTANCIA, this.margem, direcao);
    if (alvo.dx === 0 && alvo.dz === 0) {
      this.w1 = null;
      this.w2 = null;
      return;
    }
    this.w1 = chaveOrigem(alvo.origem);
    this.w2 = null;
    if (parado) return;
    // W2: a troca seguinte a W1 pela mesma trajetória, com o corpo rebaseado para W1.
    const [seguinte] = preverSequencia(alvo.origem[0], alvo.origem[1], localX - alvo.dx, localZ - alvo.dz, dir, this.margem, 1);
    if (seguinte) this.w2 = chaveOrigem(seguinte.origem);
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
    };
    this.janelas.set(chave, j);
    return j;
  }

  private removerJanela(j: JanelaFila<C>): void {
    if (j.conteudo) this.deps.cena.descartarConteudo(j.conteudo);
    j.conteudo = null;
    this.janelas.delete(j.chave);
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

  /** Só W1 e W2 ficam (sem alvo: as que ainda estão perto). Dado de chunk não sai. */
  private manterJanelas(): void {
    const alvos = [this.w1, this.w2].filter((k): k is string => k !== null);
    for (const j of [...this.janelas.values()]) {
      if (alvos.length ? !alvos.includes(j.chave) : !this.aindaPerto(j)) this.removerJanela(j);
    }
    for (const k of alvos) if (!this.janelas.has(k)) this.criarJanela(k);
  }

  /** As janelas na ordem da montagem: W1, W2 (sem alvo, as que ficaram). */
  private ordemJanelas(): Array<JanelaFila<C>> {
    if (!this.w1) return [...this.janelas.values()];
    const out: Array<JanelaFila<C>> = [];
    const j1 = this.janelas.get(this.w1);
    if (j1) out.push(j1);
    const j2 = this.w2 ? this.janelas.get(this.w2) : undefined;
    if (j2) out.push(j2);
    return out;
  }

  /** `despejar` da cena não solta chunk de W1/W2 nem com dados guardados ou pedidos. */
  private proteger(): void {
    const chaves = new Set<string>(this.dadosChunk.keys());
    for (const k of this.emVooJanela?.chaves ?? []) chaves.add(k);
    for (const j of this.janelas.values()) {
      for (const [cx, cz] of chunksDeOrigem(j.origem[0], j.origem[1])) chaves.add(chaveChunk(cx, cz));
    }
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
    const { gerente, cena } = this.deps;
    for (const [k, e] of this.dadosChunk) {
      const fonte = this.fonte(e.cx, e.cz);
      if (!fonte) {
        // Sem janela que o cubra agora (o alvo mudou com o pedido em voo): o
        // dado fica enquanto o chunk está perto (a janela atual mais um anel de
        // chunks, onde W1 e W2 nascem) ou numa janela em preparo.
        const relevante =
          dentro(gerente.origem, e.cx, e.cz, 1) || [...this.janelas.values()].some((j) => dentro(j.origem, e.cx, e.cz));
        if (!relevante) this.dadosChunk.delete(k);
        continue;
      }
      cena.garantirChunk(e.cx, e.cz, fonte, e.dados);
      this.dadosChunk.delete(k);
    }
  }

  /**
   * Uma etapa da fase `dados` da janela: Mundo, Superfície, água, extras e o
   * conteúdo da cena (com os 25 chunks garantidos no cache; os sem dados
   * esperam). Devolve `false` se não havia o que fazer.
   */
  private etapaDados(j: JanelaFila<C>): boolean {
    const { construir, cena } = this.deps;
    const d = j.dados;
    if (!d || j.conteudo) return false;
    if (!j.mundo) {
      j.mundo = construir.mundo(d.mapa, d.vegetacao);
    } else if (!j.superficie) {
      j.superficie = construir.superficie(d.mapa, d.vegetacao, d.estatico);
    } else if (!j.agua) {
      j.agua = construir.agua(d.mapa, d.estatico);
    } else if (construir.extras && !j.extrasFeito) {
      j.extras = construir.extras(d.mapa, d.vegetacao, d.estatico);
      j.extrasFeito = true;
    } else {
      this.entregarDados();
      const fonte = { mapa: d.mapa, vegetacao: d.vegetacao };
      for (const [cx, cz] of chunksDeOrigem(j.origem[0], j.origem[1])) cena.garantirChunk(cx, cz, fonte);
      j.conteudo = cena.preparar(d.mapa, j.mundo, { vegetacao: d.vegetacao, gramaChunks: [] });
    }
    return true;
  }

  /** Chunks da janela que a troca exige montados (os que a câmera vê ou vai ver logo). */
  private necessarios(j: { origem: readonly [number, number] }): Array<[number, number]> {
    const todos = chunksDeOrigem(j.origem[0], j.origem[1]);
    const peg = this.peg;
    if (!peg) return todos;
    return todos.filter(([cx, cz]) => cruza(caixaDoChunk(cx, cz), peg, MARGEM_NECESSARIA));
  }

  private pronta(j: JanelaFila<C>): boolean {
    if (!j.conteudo || !j.conteudo.janelaPronta) return false;
    const { cena } = this.deps;
    return this.necessarios(j).every(([cx, cz]) => cena.chunkMontado(cx, cz));
  }

  private fase(j: JanelaFila<C>): FasePrefetch {
    if (!j.dados) return 'pedido';
    if (!j.conteudo) return 'dados';
    return this.pronta(j) ? 'pronto' : 'cena';
  }

  /** Os chunks a montar, por urgência: os da atual e de W1 antes dos de W2. */
  private ordemMontagem(): Array<[number, number]> {
    const { cena, gerente } = this.deps;
    const janelas = this.ordemJanelas();
    const origensA: Array<readonly [number, number]> = [gerente.origem];
    if (janelas[0]) origensA.push(janelas[0].origem);
    const origensB: Array<readonly [number, number]> = janelas.slice(1).map((j) => j.origem);
    const vistos = new Set<string>();
    const lista: Array<{ c: [number, number]; g: number; p: number }> = [];
    const somar = (origens: Array<readonly [number, number]>, g: number): void => {
      for (const o of origens) {
        for (const c of chunksDeOrigem(o[0], o[1])) {
          const k = chaveChunk(c[0], c[1]);
          if (vistos.has(k)) continue;
          vistos.add(k);
          if (cena.chunkMontado(c[0], c[1]) || !cena.chunkTemDados(c[0], c[1])) continue;
          lista.push({ c, g, p: this.prioridade(c[0], c[1]) });
        }
      }
    };
    somar(origensA, 0);
    somar(origensB, 1);
    lista.sort((a, b) => a.g - b.g || a.p - b.p);
    return lista.map((x) => x.c);
  }

  /** Fase `dados` (W1 antes de W2), trabalhos da janela e jobs de chunk, no orçamento. */
  private montar(): void {
    const { cena, log, gerente } = this.deps;
    const t0 = this.agora();
    let fez = false;
    const resta = (): boolean => !fez || this.agora() - t0 < PREFETCH_ORCAMENTO_MS;
    const janelas = this.ordemJanelas();
    for (const j of janelas) {
      while (j.dados && !j.conteudo && resta()) {
        const t = this.agora();
        this.etapaDados(j);
        j.msDados += this.agora() - t;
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
      const ordem = this.ordemMontagem();
      if (ordem.length) {
        const t = this.agora();
        const orcamento = Math.max(0, PREFETCH_ORCAMENTO_MS - (t - t0));
        const jobs = cena.passoChunks(orcamento, ordem);
        const ms = this.agora() - t;
        if (janelas[0]) janelas[0].msCena += ms;
        if (ms > LIMIAR_TAREFA_MS) log.info('GALAPAGO_TAREFA', { onde: 'passo', ms: Number(ms.toFixed(1)), jobs });
      }
    }
    for (const j of janelas) {
      if (j.prontaLogada || !this.pronta(j)) continue;
      j.prontaLogada = true;
      const atual = gerente.mapa.origem;
      const necessarios = this.necessarios(j);
      log.info('GALAPAGO_PREFETCH', {
        origem: j.origem,
        atual: [atual[0], atual[1]],
        fila: true,
        workerMs: Number(j.workerMs.toFixed(1)),
        dadosMs: Number(j.msDados.toFixed(1)),
        cenaMs: Number(j.msCena.toFixed(1)),
        necessarios: necessarios.length,
        montados: chunksDeOrigem(j.origem[0], j.origem[1]).filter(([cx, cz]) => cena.chunkMontado(cx, cz)).length,
        totalMs: Number((this.agora() - j.criadaEm).toFixed(1)),
      });
    }
  }

  /**
   * ÚLTIMO RECURSO (item 4): um chunk da janela ATUAL que a pegada cruza e não
   * está montado é montado inteiro agora (com o que faltar calculado aqui), no
   * máximo um por quadro — o mais perto do corpo.
   */
  private ultimoRecurso(): void {
    const peg = this.peg;
    if (!peg) return;
    const { gerente, cena, log } = this.deps;
    const [ox, oz] = gerente.origem;
    const corpo = { x0: this.corpoX, z0: this.corpoZ, x1: this.corpoX, z1: this.corpoZ };
    let melhor: [number, number] | null = null;
    let melhorD = Infinity;
    for (const [cx, cz] of chunksDeOrigem(ox, oz)) {
      const b = caixaDoChunk(cx, cz);
      if (!cruza(b, peg) || cena.chunkMontado(cx, cz)) continue;
      const d = distanciaChebyshev(b, corpo);
      if (d < melhorD) {
        melhorD = d;
        melhor = [cx, cz];
      }
    }
    if (!melhor) return;
    const [cx, cz] = melhor;
    const fonte = { mapa: gerente.mapa, vegetacao: cena.vegetacao };
    const guardado = this.dadosChunk.get(chaveChunk(cx, cz));
    if (guardado) {
      cena.garantirChunk(cx, cz, fonte, guardado.dados);
      this.dadosChunk.delete(chaveChunk(cx, cz));
    }
    const comDados = cena.chunkTemDados(cx, cz);
    const t = this.agora();
    cena.montarChunkJa(cx, cz, fonte);
    log.info('GALAPAGO_CHUNK_SINC', { chunk: [cx, cz], ms: Number((this.agora() - t).toFixed(1)), dados: comDados });
  }

  /** A fila por chunk, um pouco por quadro (depois de `atualizarJanela`). */
  atualizarPrefetch(): void {
    const { log } = this.deps;
    const t0 = this.agora();
    this.lerQuadro();
    this.ultimoRecurso();
    const voo = this.emVooJanela;
    if (voo && this.agora() - voo.enviadoEm > PREFETCH_VIGIA_MS) {
      // Worker travado/perdido: solta o pedido. B21: se ele ainda está na fila
      // do Worker, nada sai até ele responder (a resposta, mesmo atrasada, serve).
      log.aviso('GALAPAGO_PREFETCH_ERRO', 'pedido sem resposta em 15 s');
      if (this._emVoo > 0) this._vigiaEstourou = true;
      if (voo.janela) {
        const j = this.janelas.get(chaveOrigem(voo.origem));
        if (j && !j.dados) j.pedida = false;
      }
      this.emVooJanela = null;
    }
    this.manterJanelas();
    this.proteger();
    this.entregarDados();
    this.escalonar();
    this.montar();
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
    this.janelas.delete(j.chave);
    this._janelaPendente = null;
    this._deslocamentos++;
    const faltando = chunksDeOrigem(nova.origem[0], nova.origem[1]).filter(([cx, cz]) => !cena.chunkMontado(cx, cz)).length;
    const corpo = this.deps.corpo();
    const corpoLog = [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))];
    const alvos = this.deps.contarAlvos();
    const fatiada = OTIM.trocaFatiada;
    let msCopas = 0;
    const copas = (): void => {
      const t = this.agora();
      efeitos.definirCopas(vegetacao, j.extras);
      msCopas += this.agora() - t;
    };
    const url = (): void => {
      const t = this.agora();
      efeitos.atualizarUrl();
      msCopas += this.agora() - t;
    };
    const registro = (msTotal: number): void => {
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
      });
    };
    const logJanela = (msTotal: number): void => {
      log.info('GALAPAGO_JANELA', {
        origem: origemMundo,
        deslocamento: [dx, dz],
        corpo: corpoLog,
        alvos,
        ms: Number(msTotal.toFixed(1)),
        prefetch: true,
        fila: true,
        fatiada,
        ...(forcada ? { forcada: true } : {}),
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
    if (fatiada) {
      // No quadro da troca: rebase, ponteiros, alvos e cena (e o registro curto).
      const msTotal = this.agora() - inicioTroca;
      this._ultimoShiftMs = msTotal;
      registro(msTotal);
      this.fatias.push(copas, url, () => logJanela(msTotal));
      return;
    }
    copas();
    url();
    const msTotal = this.agora() - inicioTroca;
    this._ultimoShiftMs = msTotal;
    registro(msTotal);
    logJanela(msTotal);
  }

  /** Termina AGORA a fase `dados` e os trabalhos da janela (troca na borda da `Mundo`). */
  private completarJa(j: JanelaFila<C>): void {
    while (!j.conteudo && this.etapaDados(j)) {
      // uma etapa por volta
    }
    while (j.conteudo && !j.conteudo.janelaPronta) j.conteudo.passoJanela();
  }

  atualizarJanela(): void {
    const { gerente, cena, construir, efeitos, log } = this.deps;
    // Troca fatiada: um efeito da troca anterior por quadro.
    if (this.fatias.length) this.fatias.shift()!();
    const inicioTroca = this.agora();
    const pos = this.deps.corpo();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    const prevista = gerente.prever(localX, localZ, this.margem);
    if (!prevista.mudou) {
      this._janelaPendente = null;
      return;
    }
    this.peg = this.deps.pegada?.() ?? null;
    const chave = chaveOrigem([prevista.origemX, prevista.origemZ]);
    const j = this.janelas.get(chave);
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
    if (!naBordaDaMundo(localX, localZ)) return;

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
    const msTotal = this.agora() - inicioTroca;
    this._ultimoShiftMs = msTotal;
    this._deslocamentos++;
    this._janelaPendente = null;
    efeitos.registrarShift({ origem: [nova.origem[0], nova.origem[1]], ms: Number(msTotal.toFixed(1)), prefetch: false, adiado: false });
    const corpo = this.deps.corpo();
    log.info('GALAPAGO_JANELA', {
      origem: origemMundo,
      deslocamento: [dx, dz],
      corpo: [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))],
      alvos: this.deps.contarAlvos(),
      ms: Number(msTotal.toFixed(1)),
      prefetch: false,
      fila: true,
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

/**
 * O coordenador do streaming do jogo: a fila por chunk (`OTIM.filaPorChunk`,
 * ligada) ou o de antes, um preparo por vez.
 */
export function novoCoordenador<C extends ConteudoFila>(deps: DepsFila<C>): CoordenadorStreaming {
  return OTIM.filaPorChunk ? new CoordenadorFila<C>(deps) : new CoordenadorJanela<C>(deps);
}
