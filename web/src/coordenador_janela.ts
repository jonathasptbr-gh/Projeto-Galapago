/**
 * COORDENADOR DO STREAMING DA JANELA — pré-construção, shift pendente, troca e
 * fallback síncrono, fora do `main` (2026-12-02).
 *
 * Até aqui esta coordenação morava inteira no `main` e não tinha teste. Ela foi
 * extraída SEM mudança de comportamento: mesmos limiares, mesma ordem de efeitos
 * no shift e os mesmos logs. Tudo o que é do navegador ou do `main` entra por
 * injeção — relógio, porta do Worker, operações da cena, construtores da janela
 * e os efeitos do shift (rebase, alvos, copas, URL, registro) —, então o teste
 * roda em Node com relógio controlado, worker falso e cena falsa.
 *
 * PRÉ-CONSTRUÇÃO DA JANELA SEGUINTE (2026-12-01).
 *
 * O shift síncrono custava ~0,5–1,5 s: mapa, vegetação, campos da grama
 * (~40% do custo), semeio e malhas, tudo no mesmo quadro. Agora, quando o corpo
 * chega a 32 células da borda (~5,5 s no sprint), um Worker prepara os dados
 * puros da próxima janela e a cena monta o conteúdo escondido em etapas de
 * ~5 ms por quadro. No cruzamento da borda a troca é só de ponteiros: nada de
 * geometria nasce no quadro do shift.
 *
 * O caminho síncrono continua existindo como fallback (previsão errada, worker
 * indisponível, teletransporte): o jogo nunca depende da pré-construção para
 * andar.
 */

import type { Agua } from './sim/agua';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import {
  MARGEM_JANELA,
  direcaoMaisProxima,
  type GerenciadorJanela,
} from './sim/mapa/gerenciador';
import type { MapaGerado } from './sim/mapa/janela';
import type { DadosJanelaPreparados } from './sim/mapa/preparo';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import type { Mundo } from './sim/mundo';
import type { Superficie } from './sim/superficie';
import type { Vec2 } from './sim/vec';
import type { DadosConteudo, MedicaoJanela } from './mundo_chunks';
import type { DadosChunks, PedidoPreparo } from './prefetch_worker';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { EstaticoJanela } from './sim/mapa/estatico_janela';

/** Px de mundo por célula (o mesmo 32 do `main` e do gerenciador). */
export const PX_CELULA = 32;
/** A janela anda quando o corpo chega a esta distância de uma borda (ver `MARGEM_JANELA`). */
export const MARGEM_SHIFT = MARGEM_JANELA;
/**
 * Quantas células de antecedência a pré-construção começa, medidas do disparo
 * de borda (o shift acontece a `MARGEM_SHIFT` da borda).
 *
 * 32 → 40 (2026-11-30): dentro de 80×80 a maior distância possível entre o
 * corpo e o disparo de QUALQUER eixo é 24 (o miolo). Com 40, todo ponto da
 * janela tem um eixo ao alcance, então mesmo PARADO (`direcaoMaisProxima`)
 * existe um lado para preparar; com 32 a borda chegava sem preparo em parte dos
 * casos e o shift caía no caminho síncrono (0,5–1,5 s de engasgo).
 */
export const PREFETCH_DISTANCIA = 40;
/** Folga (células) além da antecedência antes de jogar fora a janela preparada. */
export const PREFETCH_FOLGA = 4;
/** Orçamento de trabalho da cena por quadro durante a pré-construção. */
export const PREFETCH_ORCAMENTO_MS = 5;
/** Quadros seguidos com o MESMO alvo novo antes de descartar a montagem (~1 s). */
export const PREFETCH_DISCORDANCIA_QUADROS = 60;
/** Pedido ao Worker sem resposta por mais que isto é solto. */
export const PREFETCH_VIGIA_MS = 15000;
/** Quantas células da borda da `Mundo` ainda deixam o shift adiado. */
export const BORDA_ESPERA_CELULAS = 2;
/** Tarefa acima disto (ms) vira um `GALAPAGO_TAREFA` no console. */
export const LIMIAR_TAREFA_MS = 20;

/**
 * O corpo está a `BORDA_ESPERA_CELULAS` (ou menos) da borda da `Mundo`? É o
 * ponto em que adiar o shift deixaria de ser invisível: a `Mundo` já barra o
 * passo ali, então é hora do último recurso síncrono.
 */
export function naBordaDaMundo(localX: number, localZ: number): boolean {
  return (
    localX <= BORDA_ESPERA_CELULAS ||
    localZ <= BORDA_ESPERA_CELULAS ||
    localX >= LARGURA_JANELA - BORDA_ESPERA_CELULAS ||
    localZ >= ALTURA_JANELA - BORDA_ESPERA_CELULAS
  );
}

export type FasePrefetch = 'pedido' | 'dados' | 'cena' | 'pronto';

/** O que a cena precisa expor de um conteúdo em montagem. */
export interface ConteudoPreparavel {
  readonly medicao: MedicaoJanela;
  /** 0..1, para o relatório da pré-construção. */
  readonly progresso: number;
  /** Avança até o orçamento (ms) ou até acabar. */
  passo(orcamentoMs: number): boolean;
}

/** As operações da cena que o streaming usa (`CenaJanela` cumpre). */
export interface CenaStreaming<C extends ConteudoPreparavel> {
  readonly ultimaMedicao: MedicaoJanela | null;
  preparar(mapa: MapaGerado, mundo: Mundo, dados: DadosConteudo): C;
  /**
   * Chunks da janela de canto `(origemX, origemZ)` que a cena ainda não tem
   * (etapa 2, 2026-12-03): o Worker só prepara a grama destes. Sem o método,
   * o Worker prepara os 25.
   */
  chunksFaltando?(origemX: number, origemZ: number): Array<[number, number]>;
  aplicar(prep: C): void;
  descartarConteudo(prep: C): void;
  atualizar(mapa: MapaGerado, mundo: Mundo, vegetacao?: VegetacaoMapa): unknown;
}

/** O que o streaming usa do gerente da janela. */
export type GerenteStreaming = Pick<
  GerenciadorJanela,
  | 'semente'
  | 'origem'
  | 'mapa'
  | 'deslocamento'
  | 'prever'
  | 'aproximacao'
  | 'aplicarPrevisto'
  | 'atualizar'
>;

/** Resposta do `prefetch_worker`. */
export interface RespostaPreparo {
  id: number;
  /** Ausente na resposta de um pedido só de chunks (`chunks`). */
  dados: DadosJanelaPreparados;
  /** M-L6: resposta de `pedirChunks` (os chunks refeitos por uma cratera). */
  chunks?: DadosChunks;
  ms: number;
  /**
   * ms da thread principal para desserializar a mensagem (a parte que não é
   * buffer transferido: a vegetação, as grades do mapa). Medido no `main`.
   */
  clone?: number;
}

/** Quem recebe o que o Worker devolve. */
export interface OuvintePreparo {
  resposta(r: RespostaPreparo): void;
  erro(mensagem: string): void;
}

/** O lado do `main` do Worker: mandar um pedido e encerrar. */
export interface PortaPreparo {
  enviar(pedido: PedidoPreparo): void;
  encerrar(): void;
}

/** Os construtores puros da janela (o `main` liga terrenos e `agua.json`). */
export interface ConstrutoresJanela {
  vegetacao(mapa: MapaGerado): VegetacaoMapa;
  mundo(mapa: MapaGerado, vegetacao: VegetacaoMapa): Mundo;
  /** M-L6: `estatico` é o banhado e a água fixa que o Worker já calculou. */
  superficie(mapa: MapaGerado, vegetacao: VegetacaoMapa, estatico?: EstaticoJanela): Superficie;
  agua(mapa: MapaGerado, estatico?: EstaticoJanela): Agua;
  /**
   * M-L8: o que o `main` quer pronto antes da troca (fogo e copas das
   * partículas da janela nova), calculado na fase `dados`; chega de volta em
   * `efeitos.definirCopas`. Sem o método, nada (a troca calcula).
   */
  extras?(mapa: MapaGerado, vegetacao: VegetacaoMapa, estatico?: EstaticoJanela): unknown;
}

/** A janela nova que o `main` passa a usar (atribuída nesta ordem). */
export interface JanelaTrocada {
  origem: Vec2;
  mundo: Mundo;
  mapa: MapaGerado;
  superficie: Superficie;
  agua: Agua;
}

/**
 * Os efeitos do shift que são do `main`, chamados nesta ordem: rebase →
 * troca (origem/mundo/mapa/superfície/água) → alvos → cena → copas/URL →
 * registro.
 */
export interface EfeitosShift {
  rebasear(dx: number, dz: number): void;
  trocarJanela(janela: JanelaTrocada): void;
  refazerAlvos(mapa: MapaGerado, vegetacao: VegetacaoMapa): void;
  /** M-L8: `extras` é o que `construir.extras` preparou (ausente no caminho síncrono). */
  definirCopas(vegetacao: VegetacaoMapa, extras?: unknown): void;
  atualizarUrl(): void;
  registrarShift(dados: Record<string, unknown>): void;
}

/** Saída de log (no jogo, `console.log` e `console.warn`). */
export interface LogStreaming {
  info(tag: string, dados: unknown): void;
  aviso(tag: string, dados: unknown): void;
}

export interface DepsCoordenador<C extends ConteudoPreparavel> {
  /** Relógio em ms (no jogo, `performance.now`). */
  agora(): number;
  gerente: GerenteStreaming;
  cena: CenaStreaming<C>;
  /** Liga o Worker; pode lançar (o coordenador cai no síncrono). */
  criarPorta(ouvinte: OuvintePreparo): PortaPreparo;
  construir: ConstrutoresJanela;
  /** Posição LOCAL do corpo em px, lida na hora (o rebase a muda). */
  corpo(): Vec2;
  /** Posição local do corpo no quadro anterior, em px. */
  corpoAnterior(): Vec2;
  /** Quantos alvos a janela tem (para o log do shift). */
  contarAlvos(): number;
  efeitos: EfeitosShift;
  log: LogStreaming;
  /**
   * Margem do shift em células; sem ela, `MARGEM_SHIFT` (o jogo). Os testes de
   * caracterização fixam 16 para os cenários desenhados com a margem antiga.
   */
  margem?: number;
  /**
   * T6: os selos de edição do relevo feitos até agora; vão no pedido para o
   * Worker plantar a grama sobre o chão editado. Sem o método, nenhum.
   */
  edicoes?(): EdicaoRelevo[];
  /** Perfil de flora (F1 oficial): vai no pedido para o Worker gerar a mesma vegetação do síncrono. */
  perfilFlora?(): 'f1' | undefined;
  /**
   * Registro detalhado (2026-12-15): ms de cada etapa da troca e do preparo,
   * no quadro em que acontece (`registro_desempenho`). Sem o método, nada.
   */
  medir?(etapa: EtapaStreaming, ms: number): void;
  /**
   * Lote 8: o job mais lento da montagem de chunk dentro da etapa (nome em
   * `NOMES_JOBS_CHUNK`, ms, chunk, dados do Worker), no mesmo quadro.
   */
  medirPico?(etapa: 'prep_passo' | 'prep_ultimo', pico: { job: number; ms: number; cx: number; cz: number; dados: boolean; jobs: number }): void;
}

/** Etapas da troca e do preparo que o coordenador mede (`deps.medir`). */
export type EtapaStreaming =
  | 'troca_rebase' | 'troca_alvos' | 'troca_cena' | 'troca_copas'
  | 'sinc_mundo' | 'sinc_campos'
  | 'prep_mundo' | 'prep_superficie' | 'prep_agua' | 'prep_extras' | 'prep_preparar' | 'prep_passo'
  /** L7: o chunk do último recurso (fila por chunk), montado inteiro no quadro. */
  | 'prep_ultimo';

export interface PrefetchJanela<C> {
  origem: [number, number];
  fase: FasePrefetch;
  id: number;
  pedidoEm: number;
  workerMs: number;
  /** ms de desserialização da resposta na thread principal (null: não medido). */
  cloneMs: number | null;
  dados: DadosJanelaPreparados | null;
  mapa: MapaGerado | null;
  vegetacao: VegetacaoMapa | null;
  mundo: Mundo | null;
  superficie: Superficie | null;
  agua: Agua | null;
  /** M-L8: o que `construir.extras` devolveu (`undefined`: ainda não feito). */
  extras?: unknown;
  conteudo: C | null;
  msDados: number;
  msTotal: number;
  /**
   * B21: o pedido já foi para o Worker? Depois de um vigia estourado o
   * registro novo espera o Worker devolver o pedido velho antes de enviar.
   */
  enviado?: boolean;
}

/**
 * M-L7 (2026-12-14): a direção do PREFETCH pelo movimento. Andando, cada eixo
 * com velocidade leva um tempo até o disparo da borda para onde vai (distância
 * ÷ componente); fica só o eixo que chega primeiro. Andando reto para leste, um
 * desvio mínimo em z não aponta mais para a janela de baixo só porque a borda
 * sul está mais perto em distância. Eixo parado, ou já além do disparo (borda
 * do mundo), não conta; sem nenhum eixo, devolve a direção como veio.
 */
export function direcaoPeloMovimento(
  dir: { x: number; z: number },
  localX: number,
  localZ: number,
  margem: number
): { x: number; z: number } {
  const tempo = (v: number, antes: number, depois: number): number => {
    const d = v > 1e-4 ? depois : v < -1e-4 ? antes : -1;
    return d >= 0 ? d / Math.abs(v) : Infinity;
  };
  const tx = tempo(dir.x, localX - margem, LARGURA_JANELA - margem - localX);
  const tz = tempo(dir.z, localZ - margem, ALTURA_JANELA - margem - localZ);
  if (tx === Infinity && tz === Infinity) return dir;
  return tx <= tz ? { x: dir.x, z: 0 } : { x: 0, z: dir.z };
}

/** L4: uma janela em preparo com os dados já na thread principal (para os selos do relevo). */
export interface JanelaEmPreparo {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
  mundo: Mundo | null;
  agua: Agua | null;
}

/** L4: o resumo da janela em preparo (a próxima troca) que o `main` lê. */
export interface ResumoPrefetch {
  readonly origem: readonly [number, number];
  readonly fase: FasePrefetch;
  readonly workerMs: number;
  readonly mapa: MapaGerado | null;
  readonly vegetacao: VegetacaoMapa | null;
  readonly mundo: Mundo | null;
  readonly agua: Agua | null;
}

/**
 * L4: o que o `main` usa de um coordenador do streaming — o de antes
 * (`CoordenadorJanela`, um preparo por vez) e o da fila por chunk
 * (`CoordenadorFila`), escolhido pela chave `OTIM.filaPorChunk`.
 */
export interface CoordenadorStreaming extends EstadoStreaming {
  readonly prefetch: ResumoPrefetch | null;
  readonly workerAtivo: boolean;
  readonly workerFalhou: boolean;
  iniciarPrefetch(): void;
  atualizarPrefetch(): void;
  atualizarJanela(): void;
  pedirChunks(
    origem: [number, number],
    chunks: ReadonlyArray<readonly [number, number]>,
    edicoes: readonly EdicaoRelevo[],
    responder: (dados: DadosChunks | null) => void
  ): boolean;
  /** As janelas em preparo com mapa (o selo do relevo entra no campo e na água delas). */
  janelasEmPreparo(): JanelaEmPreparo[];
}

/** O que o relatório, o painel e o registro de quadro lento leem. */
export interface EstadoStreaming {
  readonly ultimoShiftMs: number;
  readonly deslocamentos: number;
  readonly adiamentos: number;
  readonly pendente: [number, number] | null;
  readonly prefetch: { readonly fase: FasePrefetch; readonly workerMs: number } | null;
}

/** Os campos do streaming no `debug` do relatório (mesma ordem de sempre). */
export function relatorioStreaming(e: EstadoStreaming | null): {
  ultimo_shift_ms: number;
  deslocamentos: number;
  adiamentos: number;
  pendente: [number, number] | null;
  pref: { fase: FasePrefetch; worker_ms: number } | null;
} {
  const prefetch = e?.prefetch ?? null;
  return {
    ultimo_shift_ms: Number((e?.ultimoShiftMs ?? 0).toFixed(1)),
    deslocamentos: e?.deslocamentos ?? 0,
    adiamentos: e?.adiamentos ?? 0,
    pendente: e?.pendente ?? null,
    pref: prefetch ? { fase: prefetch.fase, worker_ms: Math.round(prefetch.workerMs) } : null,
  };
}

/** A linha do streaming no painel `?debug=1`. */
export function linhaPainelStreaming(e: EstadoStreaming | null): string {
  const prefetch = e?.prefetch ?? null;
  const fase = prefetch ? prefetch.fase : '—';
  const worker = prefetch && prefetch.workerMs > 0 ? ` ${Math.round(prefetch.workerMs)}ms` : '';
  return `shift ${(e?.ultimoShiftMs ?? 0).toFixed(1)}ms  n ${e?.deslocamentos ?? 0}  pref ${fase}${worker}`;
}

export class CoordenadorJanela<C extends ConteudoPreparavel> implements CoordenadorStreaming {
  private readonly deps: DepsCoordenador<C>;
  private _prefetch: PrefetchJanela<C> | null = null;
  private prefetchId = 0;
  private porta: PortaPreparo | null = null;
  private _workerFalhou = false;
  /** Quadros seguidos em que a previsão discorda da janela já preparada. */
  private _discordancia = 0;
  /** Para qual origem foi contada a discordância (evita somar alvos alternados). */
  private _discordanciaAlvo: string | null = null;
  /**
   * SHIFT PENDENTE (2026-11-30). Quando o corpo chega à borda e a janela
   * seguinte ainda NÃO está montada, o jogo não reconstrói mais no mesmo
   * quadro: o shift fica pendente com a origem que ele vai ter, a `Mundo` atual
   * (que ainda cobre 16 células à frente) segura o corpo, e a pré-construção
   * aponta para ESTA janela. Era o caminho síncrono (campos + grama no fio
   * principal, 0,5–1,5 s) que o operador sentia como "travada" a cada troca.
   */
  private _janelaPendente: { origemX: number; origemZ: number } | null = null;
  /** Quantas vezes um shift teve de esperar conteúdo (uma por origem). */
  private _adiamentos = 0;
  private _deslocamentos = 0;
  private _ultimoShiftMs = 0;
  /** B21: pedidos enviados ao Worker ainda sem resposta (o Worker é serial). */
  private _emVoo = 0;
  /** B21: um vigia estourou com pedido em voo: não enfileira outro até ele voltar. */
  private _vigiaEstourou = false;
  /** M-L6: pedidos só de chunks em voo (id negativo → quem recebe). */
  private readonly pedidosChunks = new Map<number, (dados: DadosChunks | null) => void>();
  private pedidosChunksId = 0;

  /** Margem do shift em células (o jogo usa `MARGEM_SHIFT`). */
  private readonly margem: number;

  constructor(deps: DepsCoordenador<C>) {
    this.deps = deps;
    this.margem = deps.margem ?? MARGEM_SHIFT;
  }

  /** Janela em preparo (ou pronta), `null` quando não há. */
  get prefetch(): Readonly<PrefetchJanela<C>> | null {
    return this._prefetch;
  }

  /** Origem do shift que está esperando conteúdo, `null` quando não há. */
  get pendente(): [number, number] | null {
    return this._janelaPendente
      ? [this._janelaPendente.origemX, this._janelaPendente.origemZ]
      : null;
  }

  get adiamentos(): number {
    return this._adiamentos;
  }

  get deslocamentos(): number {
    return this._deslocamentos;
  }

  /** ms do último shift fechado (`atualizarJanela`). */
  get ultimoShiftMs(): number {
    return this._ultimoShiftMs;
  }

  get workerFalhou(): boolean {
    return this._workerFalhou;
  }

  /** O Worker está ligado? */
  get workerAtivo(): boolean {
    return this.porta !== null;
  }

  get discordancia(): number {
    return this._discordancia;
  }

  janelasEmPreparo(): JanelaEmPreparo[] {
    const p = this._prefetch;
    return p?.mapa && p.vegetacao ? [{ mapa: p.mapa, vegetacao: p.vegetacao, mundo: p.mundo, agua: p.agua }] : [];
  }

  get discordanciaAlvo(): string | null {
    return this._discordanciaAlvo;
  }

  private agora(): number {
    return this.deps.agora();
  }

  /** As quatro etapas da troca no registro detalhado (`deps.medir`). */
  private medirTroca(rebase: number, alvos: number, cena: number, copas: number): void {
    const medir = this.deps.medir;
    if (!medir) return;
    medir('troca_rebase', rebase);
    medir('troca_alvos', alvos);
    medir('troca_cena', cena);
    medir('troca_copas', copas);
  }

  /** Liga o Worker do preparo. Falha de Worker não quebra o jogo: cai no sync. */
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

  private receberResposta(resposta: RespostaPreparo): void {
    const tMsg = this.agora();
    this._emVoo = Math.max(0, this._emVoo - 1);
    if (this._emVoo === 0) this._vigiaEstourou = false;
    const prefetch = this._prefetch;
    const chunks = this.pedidosChunks.get(resposta.id);
    if (chunks) {
      // M-L6: pedido só de chunks (cratera): vai a quem pediu; o registro da
      // janela que esperava o Worker ficar livre segue agora.
      this.pedidosChunks.delete(resposta.id);
      chunks(resposta.chunks ?? null);
      if (prefetch && !prefetch.enviado && !this._vigiaEstourou) this.enviarPedido(prefetch);
      return;
    }
    if (!prefetch || prefetch.fase !== 'pedido') return;
    // B21: a resposta atrasada (vigia estourado) da MESMA origem serve; antes
    // era jogada fora pelo id e o aparelho lento nunca recebia um preparo.
    const origem = resposta.dados?.mapa?.origem;
    const mesmaOrigem = !!origem && origem[0] === prefetch.origem[0] && origem[1] === prefetch.origem[1];
    if (resposta.id !== prefetch.id && !mesmaOrigem) {
      // O Worker ficou livre: o registro que esperava por ele segue agora.
      if (!prefetch.enviado) this.enviarPedido(prefetch);
      return;
    }
    prefetch.dados = resposta.dados;
    prefetch.workerMs = resposta.ms;
    prefetch.cloneMs = resposta.clone ?? null;
    prefetch.fase = 'dados';
    const msMsg = this.agora() - tMsg;
    if (msMsg > LIMIAR_TAREFA_MS) {
      this.deps.log.info('GALAPAGO_TAREFA', { onde: 'worker_msg', ms: Number(msMsg.toFixed(1)) });
    }
  }

  /** Manda ao Worker o pedido do registro (chunks e selos lidos agora). */
  private enviarPedido(prefetch: PrefetchJanela<C>): void {
    if (!this.porta) return;
    const { cena, gerente } = this.deps;
    const [ox, oz] = prefetch.origem;
    const chunks = cena.chunksFaltando?.(ox, oz);
    const edicoes = this.deps.edicoes?.() ?? [];
    const perfilFlora = this.deps.perfilFlora?.();
    prefetch.enviado = true;
    prefetch.pedidoEm = this.agora();
    this._emVoo++;
    this.porta.enviar({
      ...(perfilFlora ? { perfilFlora } : {}),
      // M-L6: o banhado e a água fixa vêm prontos para a fase `dados`.
      estatico: true,
      id: prefetch.id,
      origemX: ox,
      origemZ: oz,
      semente: gerente.semente,
      ...(chunks ? { chunks } : {}),
      ...(edicoes.length ? { edicoes: edicoes.map((e) => ({ ...e })) } : {}),
    });
  }

  /**
   * M-L6: pede ao Worker os dados de alguns chunks (grama, relevo, margem,
   * lâmina e flora) da janela de canto `origem`, com os selos dados. A
   * resposta vai a `responder` (com `null` se o Worker falhar). Sem Worker,
   * devolve `false` e não chama nada: quem pediu calcula na thread principal.
   */
  pedirChunks(
    origem: [number, number],
    chunks: ReadonlyArray<readonly [number, number]>,
    edicoes: readonly EdicaoRelevo[],
    responder: (dados: DadosChunks | null) => void
  ): boolean {
    if (!this.porta || this._workerFalhou) return false;
    // Ids negativos: não se confundem com os da janela (o vigia e o B21 contam
    // só o que está em voo).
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
    // Os pedidos de chunks em voo não voltam: quem pediu calcula sozinho.
    const pendentes = [...this.pedidosChunks.values()];
    this.pedidosChunks.clear();
    for (const responder of pendentes) responder(null);
    this.deps.log.aviso('GALAPAGO_PREFETCH_ERRO', mensagem);
  }

  /** Joga fora a janela preparada (direção mudou, borda deixou de ser próxima). */
  private descartarPrefetch(): void {
    if (!this._prefetch) return;
    if (this._prefetch.conteudo) this.deps.cena.descartarConteudo(this._prefetch.conteudo);
    this._prefetch = null;
  }

  /**
   * Avança a pré-construção um pouco por quadro. Enquanto o corpo está a mais
   * de `PREFETCH_DISTANCIA` células de qualquer borda não há nada a preparar;
   * ao se aproximar, a janela que VAI valer é prevista por `gerente.aproximacao`
   * (a mesma regra do shift) e o trabalho é fatiado:
   *
   * 1. Worker: mapa + vegetação + campos + matrizes da grama (~fora do quadro);
   * 2. principal, uma vez: `Mundo`, `Superficie` e campo de água (~10 ms medidos);
   * 3. principal, em etapas de ~5 ms: terreno (25 chunks), flora, grama, POIs, mar.
   *
   * Se a direção mudar, a previsão muda e tudo é refeito; nada disso mexe na
   * janela que está na tela.
   */
  atualizarPrefetch(): void {
    const { gerente, cena, construir, log } = this.deps;
    const tPrefetch = this.agora();
    const pos = this.deps.corpo();
    const anterior = this.deps.corpoAnterior();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    // A direção do ÚLTIMO quadro (px → células): andando, é ela que diz para qual
    // borda o corpo vai e evita preparar a errada.
    const dir = {
      x: (pos.x - anterior.x) / PX_CELULA,
      z: (pos.y - anterior.y) / PX_CELULA,
    };
    // PARADO (2026-11-30): a direção do último quadro é zero e antes não havia
    // preparo nenhum — a borda chegava com o jogo no caminho síncrono. No lugar
    // do zero, aponta para o eixo cujo disparo de borda está mais perto; andando,
    // a direção real continua mandando (ela evita preparar a borda errada).
    const parado = Math.hypot(dir.x, dir.z) < 1e-4;
    const direcao = parado
      ? direcaoMaisProxima(
          gerente.origem[0],
          gerente.origem[1],
          localX,
          localZ,
          this.margem,
          PREFETCH_DISTANCIA
        )
      : direcaoPeloMovimento(dir, localX, localZ, this.margem);
    // Com o shift PENDENTE o alvo não é previsão: é a janela que o jogo está
    // esperando para trocar. É ela que precisa ficar pronta primeiro.
    const pendente = this._janelaPendente;
    const alvo = pendente
      ? {
          origem: [pendente.origemX, pendente.origemZ] as [number, number],
          dx: pendente.origemX - gerente.origem[0],
          dz: pendente.origemZ - gerente.origem[1],
        }
      : gerente.aproximacao(localX, localZ, PREFETCH_DISTANCIA, this.margem, direcao);
    const perto = alvo.dx !== 0 || alvo.dz !== 0;

    /** A janela preparada ainda serve para a posição atual? */
    const aindaPerto = (): boolean => {
      if (!this._prefetch) return false;
      const ddx = this._prefetch.origem[0] - gerente.origem[0];
      const ddz = this._prefetch.origem[1] - gerente.origem[1];
      const oeste = localX - this.margem;
      const leste = LARGURA_JANELA - this.margem - localX;
      const norte = localZ - this.margem;
      const sul = ALTURA_JANELA - this.margem - localZ;
      const folga = PREFETCH_DISTANCIA + PREFETCH_FOLGA;
      if (ddx > 0 && leste > folga) return false;
      if (ddx < 0 && oeste > folga) return false;
      if (ddz > 0 && sul > folga) return false;
      if (ddz < 0 && norte > folga) return false;
      return true;
    };

    if (
      this._prefetch &&
      this._prefetch.fase === 'pedido' &&
      this.agora() - this._prefetch.pedidoEm > PREFETCH_VIGIA_MS
    ) {
      // Worker travado/perdido: solta o pedido e deixa uma próxima tentativa.
      // B21: se o pedido foi mesmo enviado, ele continua na fila do Worker; o
      // próximo registro espera a resposta dele (que serve se a origem for a
      // mesma) em vez de enfileirar outro atrás.
      log.aviso('GALAPAGO_PREFETCH_ERRO', 'pedido sem resposta em 15 s');
      if (this._prefetch.enviado && this._emVoo > 0) this._vigiaEstourou = true;
      this.descartarPrefetch();
      return;
    }

    if (!perto) {
      // Sem lado a preparar (empate no miolo ou borda do mundo): mantém o que já
      // está perto da borda e descarta só quando o corpo realmente se afastou.
      if (this._prefetch && !aindaPerto()) this.descartarPrefetch();
      if (!this._prefetch) return;
    } else if (
      this._prefetch &&
      (this._prefetch.origem[0] !== alvo.origem[0] || this._prefetch.origem[1] !== alvo.origem[1])
    ) {
      if (this._janelaPendente) {
        // Com shift PENDENTE o alvo é certo e urgente: não há o que esperar dos
        // 60 quadros que existem só para o vagar da autonomia. Troca já.
        this.descartarPrefetch();
        this._discordancia = 0;
        this._discordanciaAlvo = null;
      } else if (this._prefetch.fase === 'pronto' && aindaPerto()) {
        // Já pronta e ainda perto da borda dela: o vagar da autonomia troca a
        // direção por alguns quadros, mas a janela continua valendo. Não joga fora.
        this._discordancia = 0;
        this._discordanciaAlvo = null;
        return;
      } else {
        // Ainda montando: só descarta quando o MESMO alvo novo se sustenta por
        // 60 quadros (~1 s). Alvos alternados não somam (o vagar oscila).
        const chave = `${alvo.origem[0]},${alvo.origem[1]}`;
        if (this._discordanciaAlvo === chave) this._discordancia++;
        else {
          this._discordanciaAlvo = chave;
          this._discordancia = 1;
        }
        if (this._discordancia < PREFETCH_DISCORDANCIA_QUADROS) return;
        this.descartarPrefetch();
        this._discordancia = 0;
        this._discordanciaAlvo = null;
      }
    } else {
      this._discordancia = 0;
      this._discordanciaAlvo = null;
    }

    if (!this._prefetch) {
      if (!this.porta || this._workerFalhou) return;
      this._discordancia = 0;
      const id = ++this.prefetchId;
      this._prefetch = {
        origem: [alvo.origem[0], alvo.origem[1]],
        fase: 'pedido',
        id,
        pedidoEm: this.agora(),
        workerMs: 0,
        cloneMs: null,
        dados: null,
        mapa: null,
        vegetacao: null,
        mundo: null,
        superficie: null,
        agua: null,
        conteudo: null,
        msDados: 0,
        msTotal: 0,
        enviado: false,
      };
      if (!this._vigiaEstourou) this.enviarPedido(this._prefetch);
      return;
    }

    const prefetch = this._prefetch;
    // Fase `dados` em etapas (2026-12-12): Mundo, Superfície, campo de água e o
    // preparo da cena, uma por vez, até gastar o orçamento do quadro. A
    // primeira etapa do quadro sempre roda (progresso garantido); as outras
    // ficam para o quadro seguinte se o orçamento acabou. Mesmas funções e
    // mesma ordem: o resultado é o mesmo do bloco único de antes.
    let gastoDados = 0;
    if (prefetch.fase === 'dados' && prefetch.dados) {
      const t0 = this.agora();
      const dados = prefetch.dados;
      prefetch.mapa = dados.mapa;
      prefetch.vegetacao = dados.vegetacao;
      for (;;) {
        const t = this.agora();
        let etapa: EtapaStreaming;
        if (!prefetch.mundo) {
          etapa = 'prep_mundo';
          prefetch.mundo = construir.mundo(dados.mapa, dados.vegetacao);
        } else if (!prefetch.superficie) {
          etapa = 'prep_superficie';
          prefetch.superficie = construir.superficie(dados.mapa, dados.vegetacao, dados.estatico);
        } else if (!prefetch.agua) {
          etapa = 'prep_agua';
          prefetch.agua = construir.agua(dados.mapa, dados.estatico);
        } else if (construir.extras && !('extras' in prefetch)) {
          // M-L8: fogo e copas da janela nova saem do quadro da troca.
          etapa = 'prep_extras';
          prefetch.extras = construir.extras(dados.mapa, dados.vegetacao, dados.estatico);
        } else {
          prefetch.conteudo = cena.preparar(dados.mapa, prefetch.mundo, {
            vegetacao: dados.vegetacao,
            gramaChunks: dados.gramaChunks,
            // O Worker também gerou os chunks do mapa e a margem d'água dos
            // chunks novos: a montagem no quadro não refaz essa conta.
            ...(dados.chunksMapa ? { chunksMapa: dados.chunksMapa } : {}),
            ...(dados.margens ? { margens: dados.margens } : {}),
            // M-L2 (2026-12-14): e a flora dos chunks novos já planejada; sem
            // repassar, a cena replanejava no quadro (2–34 ms por chunk).
            ...(dados.floras ? { floras: dados.floras } : {}),
          });
          prefetch.fase = 'cena';
          this.deps.medir?.('prep_preparar', this.agora() - t);
          break;
        }
        const msEtapa = this.agora() - t;
        prefetch.msDados += msEtapa;
        this.deps.medir?.(etapa, msEtapa);
        if (this.agora() - t0 >= PREFETCH_ORCAMENTO_MS) break;
      }
      gastoDados = this.agora() - t0;
    }

    // O primeiro passo da cena só entra no mesmo quadro se a fase `dados`
    // deixou orçamento.
    if (prefetch.fase === 'cena' && prefetch.conteudo && gastoDados < PREFETCH_ORCAMENTO_MS) {
      const tPasso = this.agora();
      const terminou = prefetch.conteudo.passo(PREFETCH_ORCAMENTO_MS);
      const msPasso = this.agora() - tPasso;
      this.deps.medir?.('prep_passo', msPasso);
      if (msPasso > LIMIAR_TAREFA_MS) {
        log.info('GALAPAGO_TAREFA', {
          onde: 'passo',
          ms: Number(msPasso.toFixed(1)),
          jobs: prefetch.conteudo.progresso,
        });
      }
      if (terminou) {
        prefetch.fase = 'pronto';
        prefetch.msTotal = this.agora() - prefetch.pedidoEm;
        // `gerente.mapa` é sempre o `mapaJanela` do `main`: os dois só mudam
        // juntos (boot e os dois caminhos do shift).
        const atual = gerente.mapa.origem;
        log.info('GALAPAGO_PREFETCH', {
          origem: prefetch.origem,
          atual: [atual[0], atual[1]],
          workerMs: Number(prefetch.workerMs.toFixed(1)),
          dadosMs: Number(prefetch.msDados.toFixed(1)),
          cenaMs: prefetch.conteudo.medicao.totalMs,
          cenaEtapas: {
            terreno: prefetch.conteudo.medicao.terrenoMs,
            relevo: prefetch.conteudo.medicao.relevoMs,
            flora: prefetch.conteudo.medicao.floraMs,
            grama: prefetch.conteudo.medicao.gramaMs,
            pois: prefetch.conteudo.medicao.poisMs,
            mar: prefetch.conteudo.medicao.marMs,
          },
          totalMs: Number(prefetch.msTotal.toFixed(1)),
        });
      }
    }
    const msPrefetch = this.agora() - tPrefetch;
    if (msPrefetch > LIMIAR_TAREFA_MS) {
      log.info('GALAPAGO_TAREFA', { onde: 'prefetch_frame', ms: Number(msPrefetch.toFixed(1)) });
    }
  }

  /**
   * STREAMING (mundo em chunks): a janela anda quando o corpo chega a 16
   * células de uma borda. A `Mundo` é regenerada e TODA posição local é
   * rebaseada — corpo, adversário, traço, rota, marcas, tiros, depósitos e o
   * buffer de gesto. O lobo, o clima, a câmera e o HUD NÃO são recriados; a
   * cena troca só o conteúdo da janela (terreno, flora, grama, mar, POIs).
   *
   * Caminho normal: a janela seguinte já foi montada escondida
   * (pré-construção) e a troca só APLICA o conteúdo. Fallback: reconstrói tudo
   * aqui, como na F6.
   */
  atualizarJanela(): void {
    const { gerente, cena, construir, efeitos, log } = this.deps;
    const inicioTroca = this.agora();
    const pos = this.deps.corpo();
    const localX = pos.x / PX_CELULA;
    const localZ = pos.y / PX_CELULA;
    const prevista = gerente.prever(localX, localZ, this.margem);
    if (!prevista.mudou) {
      this._janelaPendente = null;
      return;
    }

    // --- caminho da pré-construção: só troca o que já está pronto ----------
    const prefetch = this._prefetch;
    if (
      prefetch &&
      prefetch.fase === 'pronto' &&
      prefetch.conteudo &&
      prefetch.mapa &&
      prefetch.vegetacao &&
      prefetch.mundo &&
      prefetch.superficie &&
      prefetch.agua &&
      prefetch.origem[0] === prevista.origemX &&
      prefetch.origem[1] === prevista.origemZ &&
      gerente.aplicarPrevisto(prefetch.mapa, localX, localZ, this.margem)
    ) {
      const nova = prefetch.mapa;
      const novoMundo = prefetch.mundo;
      const vegetacao = prefetch.vegetacao;
      const conteudoPronto = prefetch.conteudo;
      const [dx, dz] = gerente.deslocamento;

      const tRebase = this.agora();
      efeitos.rebasear(dx, dz);
      const origemMundo = { x: nova.origem[0], y: nova.origem[1] };
      efeitos.trocarJanela({
        origem: origemMundo,
        mundo: novoMundo,
        mapa: nova,
        superficie: prefetch.superficie,
        agua: prefetch.agua,
      });
      const msRebase = this.agora() - tRebase;

      const tAlvos = this.agora();
      efeitos.refazerAlvos(nova, vegetacao);
      const msAlvos = this.agora() - tAlvos;

      const tCena = this.agora();
      cena.aplicar(conteudoPronto);
      const msCena = this.agora() - tCena;

      const tCopas = this.agora();
      efeitos.definirCopas(vegetacao, prefetch.extras);
      efeitos.atualizarUrl();
      const msCopas = this.agora() - tCopas;
      this.medirTroca(msRebase, msAlvos, msCena, msCopas);

      const msTotal = this.agora() - inicioTroca;
      this._ultimoShiftMs = msTotal;
      this._deslocamentos++;
      this._janelaPendente = null;
      efeitos.registrarShift({
        origem: [nova.origem[0], nova.origem[1]],
        ms: Number(msTotal.toFixed(1)),
        prefetch: true,
        adiado: false,
        worker: Math.round(prefetch.workerMs),
        cena: conteudoPronto.medicao.totalMs,
        // `Mundo` + `Superficie` + água montados num quadro só (fase dados).
        sim: Number(prefetch.msDados.toFixed(1)),
        ...(prefetch.cloneMs !== null ? { clone: Number(prefetch.cloneMs.toFixed(1)) } : {}),
        // Chunks montados por esta troca (os outros já estavam guardados).
        ...(conteudoPronto.medicao.chunksNovos !== undefined
          ? { novos: conteudoPronto.medicao.chunksNovos }
          : {}),
      });
      const corpo = this.deps.corpo();
      log.info('GALAPAGO_JANELA', {
        origem: origemMundo,
        deslocamento: [dx, dz],
        corpo: [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))],
        alvos: this.deps.contarAlvos(),
        ms: Number(msTotal.toFixed(1)),
        prefetch: true,
        prefetchMs: {
          worker: Number(prefetch.workerMs.toFixed(1)),
          dados: Number(prefetch.msDados.toFixed(1)),
          cena: conteudoPronto.medicao.totalMs,
          preparo: Number(prefetch.msTotal.toFixed(1)),
        },
        etapas: {
          rebase: Number(msRebase.toFixed(1)),
          alvos: Number(msAlvos.toFixed(1)),
          cena: Number(msCena.toFixed(1)),
          copas: Number(msCopas.toFixed(1)),
        },
        cena: conteudoPronto.medicao,
      });
      this._prefetch = null;
      return;
    }

    // --- SEM CONTEÚDO PRONTO: adia o shift, não reconstrói no quadro ---------
    // Já houve a tentativa de casar a janela preparada; se chegou aqui, ela não
    // serve. Antes o jogo refazia mapa + vegetação + campos + grama + cena no fio
    // principal: 0,5–1,5 s de tela travada a cada 16 células. Agora o shift fica
    // PENDENTE (esta origem), o corpo continua andando nas 16 células que a
    // `Mundo` atual ainda cobre, e a pré-construção passa a mirar esta janela. O
    // caminho síncrono só entra como último recurso, com o corpo já colado na
    // borda da `Mundo` — parar ali seria pior do que um engasgo.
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
        pref: this._prefetch?.fase ?? null,
      });
    }
    if (!naBordaDaMundo(localX, localZ)) return;

    // --- fallback síncrono: último recurso, na borda da `Mundo` -------------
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

    // A superfície e a água são puras do mapa: calculadas aqui e atribuídas com
    // a origem/`Mundo`/mapa numa troca só (o `main` não lê nada no meio).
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
    this.medirTroca(msRebase, msAlvos, msCena, msCopas);
    this.deps.medir?.('sinc_mundo', msVegetacao + msMundo);
    this.deps.medir?.('sinc_campos', msSuperficie + msAgua);

    const msTotal = this.agora() - inicioTroca;
    this._ultimoShiftMs = msTotal;
    this._deslocamentos++;
    this._janelaPendente = null;
    efeitos.registrarShift({
      origem: [nova.origem[0], nova.origem[1]],
      ms: Number(msTotal.toFixed(1)),
      prefetch: false,
      adiado: false,
    });
    const corpo = this.deps.corpo();
    log.info('GALAPAGO_JANELA', {
      origem: origemMundo,
      deslocamento: [dx, dz],
      corpo: [Number(corpo.x.toFixed(1)), Number(corpo.y.toFixed(1))],
      alvos: this.deps.contarAlvos(),
      ms: Number(msTotal.toFixed(1)),
      prefetch: false,
      msBruto: Number(msGerente.toFixed(1)),
      // Breakdown do `atualizarJanela`. `cena` traz o de dentro do `montar`
      // (terreno/relevo/flora/grama/mar/descarte) medido na própria camada.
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
    // PREPARO OBSOLETO (2026-12-02): o preparo em curso mirava uma janela
    // vizinha da ANTIGA — em geral a que acabou de virar a atual pelo caminho
    // síncrono. Mantido, ele montava uma duplicata da janela na tela e, pronto,
    // bloqueava o pedido da seguinte (o próximo shift saía adiado). Sai pelo
    // descarte de sempre; o caminho da pré-construção já zera o seu acima.
    this.descartarPrefetch();
  }
}
