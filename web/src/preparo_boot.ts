/**
 * BOOT PELO WORKER (M-L3, 2026-12-14; DS21).
 *
 * O preparo puro do streaming (`prepararJanela`) faz a janela inteira da
 * abertura no Worker, em dois pedidos: primeiro o MAPA (relevo, vegetação e,
 * perto da montanha, o plano dela, que leva segundos), para a thread principal
 * fazer a `Mundo`, a água e o fogo sem gerar nada de novo; depois os 25 CHUNKS
 * (grama, margem, lâmina e flora), assim que o resumo do asset da flora chega.
 * O segundo reaproveita o mapa do primeiro, que o Worker guarda.
 *
 * A janela pronta fica guardada no aparelho (`janela_guardada`): quem volta ao
 * mesmo lugar a lê de lá, e o Worker só se aquece para o streaming.
 *
 * Um Worker só: medido no Chromium com a CPU 4× mais lenta, dividir a janela
 * em 2 ou 3 Workers (cada um refaz o mapa e as bacias, frios) deixou o
 * preparo mais lento (1,6 s com um; 1,9 s com dois; 2,4 s com três).
 *
 * O Worker continua vivo e vira o do streaming (JIT e cache de bacias já
 * quentes para a primeira troca). Sem Worker (criação falha, erro, resposta
 * que não chega no limite), devolve `null` e a thread principal faz tudo.
 */

import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { MapaGerado } from './sim/mapa/janela';
import type { EstaticoJanela } from './sim/mapa/estatico_janela';
import type { FormasDaMontanha } from './sim/mapa/formacoes_montanha';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import { chunksDaJanela, type DadosJanelaPreparados } from './sim/mapa/preparo';
import type { ResumoFlora } from './sim/flora_plano';
import type { DadosChunks, PedidoPreparo } from './prefetch_worker';

/** O que o boot usa de um Worker (o `Worker` do navegador cumpre). */
export interface WorkerPreparo {
  postMessage(mensagem: unknown): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
}

/** O mapa da janela com os selos do pedido e a vegetação dela. */
export interface MapaDoBoot {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
  /** A água, o banhado e as bacias da janela, para a thread principal não os refazer. */
  estatico?: EstaticoJanela;
  /** As formas da montanha da semente, guardadas numa visita anterior, à parte ou com a janela (o plano leva segundos). */
  formas?: FormasDaMontanha;
}
/** Os 25 chunks e quanto o Worker levou neles. */
export interface ChunksDoBoot {
  chunks: DadosChunks;
  ms: number;
}

/** Onde a janela pronta fica entre uma visita e outra (`janela_guardada`). */
export interface GuardaDoBoot {
  ler(parte: string): Promise<unknown>;
  /** Copia na hora: quem chama pode mexer no valor logo depois. */
  guardar(parte: string, valor: unknown): void;
}

export interface PedidoBoot {
  criarWorker(): WorkerPreparo;
  origem: [number, number];
  semente: number;
  edicoes: readonly EdicaoRelevo[];
  /** O resumo do asset da flora, quando ele carregar (`null`: sem asset). */
  resumo: Promise<ResumoFlora | null>;
  guarda?: GuardaDoBoot | null;
  /** Sem resposta até aqui (ms), o boot segue sem o Worker. */
  limiteMs?: number;
}

export interface PreparoBoot {
  /** O mapa e a vegetação, ou `null` (a thread principal gera). */
  readonly mapa: Promise<MapaDoBoot | null>;
  /** O preparo dos 25 chunks, ou `null` (o boot faz na thread principal). */
  readonly dados: Promise<DadosJanelaPreparados | null>;
  /**
   * O Worker, já quente, para o streaming; `null` se falhou ou já foi
   * entregue. Quem recebe troca o `onmessage`/`onerror`.
   */
  entregarWorker(): WorkerPreparo | null;
  /** Onde as formas da montanha, que chegam depois da abertura, se guardam; quem a leva não prende os chunks. */
  readonly guarda: GuardaDoBoot | null;
  /** Desiste do pedido (o jogador entrou noutro mundo): o Worker que ninguém levou se encerra. */
  largar(): void;
  /** Acabou sem os chunks: não serve a quem for entrar. */
  readonly falhou: boolean;
}

/** Limite da espera: aparelho lento leva dezenas de segundos no boot. */
export const LIMITE_BOOT_MS = 120_000;

/** Ids dos pedidos do boot (o coordenador numera os dele a partir de 1). */
export const ID_BOOT = 0;
export const ID_MAPA_BOOT = -1;

const ehMapa = (v: unknown, p: PedidoBoot): v is MapaDoBoot => {
  const m = (v as Partial<MapaDoBoot> | null)?.mapa;
  return !!m && !!(v as MapaDoBoot).vegetacao && m.semente === p.semente && m.origem[0] === p.origem[0] && m.origem[1] === p.origem[1];
};

export function pedirPreparoDoBoot(p: PedidoBoot): PreparoBoot {
  let worker: WorkerPreparo | null = null;
  let entregue = false;
  /** Os chunks já vieram (antes disso o Worker não é entregue). */
  let pronto = false;
  let fechado = false;
  let vigia: ReturnType<typeof setTimeout> | null = null;
  let resolverMapa!: (m: MapaDoBoot | null) => void;
  let resolverDados!: (d: DadosJanelaPreparados | null) => void;
  const mapa = new Promise<MapaDoBoot | null>((r) => { resolverMapa = r; });
  const dados = new Promise<DadosJanelaPreparados | null>((r) => { resolverDados = r; });
  let doMapa: MapaDoBoot | null = null;
  let chunksPedidos = false;

  /** O relógio corre só com pedido no Worker: a espera da flora (rede) não conta contra ele. */
  const vigiar = (): void => {
    if (vigia) clearTimeout(vigia);
    const limite = p.limiteMs ?? LIMITE_BOOT_MS;
    vigia = setTimeout(() => fechar(null, `sem resposta em ${Math.round(limite / 1000)} s`), limite);
  };
  const fechar = (chunks: ChunksDoBoot | null, motivo?: string): void => {
    if (fechado) return;
    fechado = true;
    pronto = chunks !== null;
    if (vigia) clearTimeout(vigia);
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      if (!chunks) {
        worker.terminate();
        worker = null;
      }
    }
    if (motivo) console.warn('GALAPAGO_BOOT_WORKER', motivo);
    resolverMapa(doMapa);
    resolverDados(chunks && doMapa ? {
      ...doMapa, ...chunks.chunks,
      ms: { mapaMs: 0, vegetacaoMs: 0, gramaMs: 0, totalMs: chunks.ms, chunks: chunks.chunks.gramaChunks.length },
    } : null);
  };
  const receberMapa = (m: MapaDoBoot): void => {
    doMapa = m;
    if (vigia && !chunksPedidos) clearTimeout(vigia);
    resolverMapa(m);
  };
  const pedido = (id: number, extra: Partial<PedidoPreparo>): PedidoPreparo => ({
    id,
    origemX: p.origem[0],
    origemZ: p.origem[1],
    semente: p.semente,
    ...(p.edicoes.length ? { edicoes: p.edicoes.map((e) => ({ ...e })) } : {}),
    ...extra,
  });
  /** A janela guardada, se a parte está lá (a leitura que falha é como não ter). */
  const lida = async (parte: string): Promise<unknown> => {
    try {
      return (await p.guarda?.ler(parte)) ?? null;
    } catch {
      return null;
    }
  };

  const pedir = async (w: WorkerPreparo): Promise<void> => {
    const guardado = p.guarda ? await lida('mapa') : null;
    if (fechado) return;
    if (ehMapa(guardado, p)) {
      // As guardadas à parte primeiro: trazem as travessias, que as da janela não têm.
      const formas = ((await lida('formas')) as FormasDaMontanha | null) ?? guardado.mapa.montanha;
      if (fechado) return;
      // Antes de qualquer pedido: o Worker não refaz o plano.
      if (formas) w.postMessage({ semente: p.semente, formas });
      receberMapa(formas ? { ...guardado, formas } : guardado);
    }
    else {
      w.postMessage(pedido(ID_MAPA_BOOT, { chunks: [], estatico: true }));
      vigiar();
    }
    const resumo = await p.resumo;
    if (fechado) return;
    // O resumo antes do pedido: com ele o Worker planeja a flora.
    if (resumo) w.postMessage({ resumoFlora: resumo });
    // Sem o asset da flora os chunks saem incompletos: não se guardam.
    const parte = resumo && p.guarda ? `chunks ${JSON.stringify(resumo)}` : null;
    const prontos = parte && doMapa ? (await lida(parte)) as ChunksDoBoot | null : null;
    if (fechado) return;
    if (prontos?.chunks?.gramaChunks?.length) {
      // O Worker faz o mapa e uma fileira para si, enquanto a cena se monta: a primeira troca o encontra quente e livre.
      w.postMessage(pedido(ID_BOOT, { aquecer: true, chunks: chunksDaJanela(...p.origem).slice(10, 15) }));
      fechar({ chunks: prontos.chunks, ms: 0 });
      return;
    }
    aoVirChunks = (c) => {
      if (parte) p.guarda?.guardar(parte, c);
    };
    chunksPedidos = true;
    w.postMessage(pedido(ID_BOOT, { janela: false, chunks: chunksDaJanela(...p.origem) }));
    vigiar();
  };
  let aoVirChunks: (c: ChunksDoBoot) => void = () => {};

  try {
    const w = p.criarWorker();
    worker = w;
    w.onmessage = (ev: MessageEvent<{ id: number; dados?: DadosJanelaPreparados; chunks?: DadosChunks; ms: number }>) => {
      const r = ev.data;
      if (r?.id === ID_MAPA_BOOT && r.dados) {
        const m: MapaDoBoot = { mapa: r.dados.mapa, vegetacao: r.dados.vegetacao, ...(r.dados.estatico ? { estatico: r.dados.estatico } : {}) };
        p.guarda?.guardar('mapa', m);
        receberMapa(m);
      } else if (r?.id === ID_BOOT && r.chunks) {
        const c: ChunksDoBoot = { chunks: r.chunks, ms: r.ms };
        aoVirChunks(c);
        fechar(c);
      }
    };
    w.onerror = (ev: ErrorEvent) => fechar(null, ev?.message || 'worker falhou');
    pedir(w).catch((err: unknown) => fechar(null, err instanceof Error ? err.message : String(err)));
  } catch (err) {
    fechar(null, err instanceof Error ? err.message : String(err));
  }
  return {
    mapa,
    dados,
    entregarWorker(): WorkerPreparo | null {
      if (entregue || !pronto) return null;
      entregue = true;
      return worker;
    },
    guarda: p.guarda ?? null,
    largar: () => {
      fechar(null);
      if (!entregue) worker?.terminate();
      worker = null;
    },
    get falhou() {
      return fechado && !pronto;
    },
  };
}

type FazerPreparo = (semente: number, origem: [number, number], edicoes: readonly EdicaoRelevo[]) => PreparoBoot;
/**
 * Um mundo pedido por vez: `adiantar` faz o previsto; `entrar` devolve o que já
 * corre, se é o mesmo e não falhou, ou larga aquele e pede o certo. Depois da
 * entrada nada fica preso aqui (são dezenas de MB).
 */
export function umPedidoPorVez(fazer: FazerPreparo): { adiantar: FazerPreparo; entrar: FazerPreparo } {
  let atual: { chave: string; preparo: PreparoBoot } | null = null;
  const adiantar: FazerPreparo = (semente, origem, edicoes) => {
    const chave = JSON.stringify([semente, origem, edicoes]);
    if (atual?.chave !== chave || atual.preparo.falhou) {
      atual?.preparo.largar();
      atual = { chave, preparo: fazer(semente, origem, edicoes) };
    }
    return atual.preparo;
  };
  return {
    adiantar,
    entrar: (...pedido) => {
      const preparo = adiantar(...pedido);
      atual = null;
      return preparo;
    },
  };
}
