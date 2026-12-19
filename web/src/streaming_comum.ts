/**
 * O QUE O STREAMING DA JANELA TEM EM COMUM — limiares, tipos das dependências
 * injetadas e funções puras que o coordenador (`coordenador_fila`), o `main`,
 * os testes e o bench usam.
 *
 * Tudo o que é do navegador ou do `main` entra no coordenador por injeção —
 * relógio, porta do Worker, operações da cena, construtores da janela e os
 * efeitos do shift (rebase, alvos, copas, URL, registro) —, então o teste roda
 * em Node com relógio controlado, worker falso e cena falsa.
 *
 * PRÉ-CONSTRUÇÃO DA JANELA SEGUINTE. O shift síncrono custava ~0,5–1,5 s:
 * mapa, vegetação, campos da grama (~40% do custo), semeio e malhas, tudo no
 * mesmo quadro. Quando o corpo chega a `PREFETCH_DISTANCIA` (40) células do
 * disparo da troca (que fica a `MARGEM_SHIFT`, 24, da borda), um Worker
 * prepara os dados puros da próxima janela e a cena monta o conteúdo escondido
 * em etapas de ~5 ms por quadro. O caminho síncrono continua existindo como
 * fallback (previsão errada, worker indisponível, teletransporte): o jogo
 * nunca depende da pré-construção para andar.
 */

import type { Agua } from './sim/agua';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { MARGEM_JANELA, type GerenciadorJanela } from './sim/mapa/gerenciador';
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
   * Lote 8: o job mais lento da montagem de chunk dentro da etapa (índice em
   * `registro_desempenho.NOMES_JOBS`, ms, chunk, dados do Worker), no mesmo quadro.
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

/** L4: o que o `main` usa do coordenador do streaming (`CoordenadorFila`). */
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
