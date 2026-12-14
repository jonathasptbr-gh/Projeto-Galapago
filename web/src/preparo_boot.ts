/**
 * BOOT PELO WORKER (M-L3, 2026-12-14).
 *
 * O boot montava os 25 chunks da janela inteiros na thread principal (grama,
 * relevo, margem d'água, lâmina e flora): ~9 s de tela de carregamento com a
 * CPU 4× mais lenta, numa tarefa só de mais de 5 s. Aqui o mesmo preparo puro
 * do streaming (`prepararJanela`) vai para o Worker; a thread principal,
 * enquanto isso, gera o mapa, a `Mundo`, a superfície, a água e o fogo, e
 * depois só monta as malhas.
 *
 * Um Worker só: medido no Chromium com a CPU 4× mais lenta, dividir a janela
 * em 2 ou 3 Workers (cada um refaz o mapa e as bacias, frios) deixou o
 * preparo mais lento (1,6 s com um; 1,9 s com dois; 2,4 s com três).
 *
 * O Worker continua vivo e vira o do streaming (JIT e cache de bacias já
 * quentes para a primeira troca). Sem Worker (criação falha, erro, resposta
 * que não chega no limite), devolve `null` e a cena faz tudo na thread
 * principal, como antes.
 */

import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { DadosJanelaPreparados } from './sim/mapa/preparo';
import type { ResumoFlora } from './sim/flora_plano';
import type { PedidoPreparo } from './prefetch_worker';

/** O que o boot usa de um Worker (o `Worker` do navegador cumpre). */
export interface WorkerPreparo {
  postMessage(mensagem: unknown): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
}

export interface PedidoBoot {
  criarWorker(): WorkerPreparo;
  origem: [number, number];
  semente: number;
  edicoes: readonly EdicaoRelevo[];
  perfilFlora?: 'f1';
  resumo: ResumoFlora | null;
  /** Sem resposta até aqui (ms), o boot segue sem o Worker. */
  limiteMs?: number;
}

export interface PreparoBoot {
  /** O preparo dos 25 chunks, ou `null` (o boot faz na thread principal). */
  readonly dados: Promise<DadosJanelaPreparados | null>;
  /**
   * O Worker, já quente, para o streaming; `null` se falhou ou já foi
   * entregue. Quem recebe troca o `onmessage`/`onerror`.
   */
  entregarWorker(): WorkerPreparo | null;
}

/** Limite da espera: aparelho lento leva dezenas de segundos no boot. */
export const LIMITE_BOOT_MS = 120_000;

/** Id do pedido do boot (o coordenador numera os dele a partir de 1). */
export const ID_BOOT = 0;

export function pedirPreparoDoBoot(p: PedidoBoot): PreparoBoot {
  let worker: WorkerPreparo | null = null;
  let entregue = false;
  /** O pedido do boot já voltou (antes disso o Worker não é entregue). */
  let pronto = false;
  const dados = new Promise<DadosJanelaPreparados | null>((resolver) => {
    let fechado = false;
    let vigia: ReturnType<typeof setTimeout> | null = null;
    const fechar = (resultado: DadosJanelaPreparados | null, motivo?: string): void => {
      if (fechado) return;
      fechado = true;
      pronto = resultado !== null;
      if (vigia) clearTimeout(vigia);
      if (worker) {
        worker.onmessage = null;
        worker.onerror = null;
        if (!resultado) {
          worker.terminate();
          worker = null;
        }
      }
      if (motivo) console.warn('GALAPAGO_BOOT_WORKER', motivo);
      resolver(resultado);
    };
    try {
      const w = p.criarWorker();
      worker = w;
      w.onmessage = (ev: MessageEvent<{ id: number; dados?: DadosJanelaPreparados }>) => {
        const r = ev.data;
        if (r?.id === ID_BOOT && r.dados) fechar(r.dados);
      };
      w.onerror = (ev: ErrorEvent) => fechar(null, ev?.message || 'worker falhou');
      // O resumo antes do pedido: com ele o Worker planeja a flora.
      if (p.resumo) w.postMessage({ resumoFlora: p.resumo });
      const pedido: PedidoPreparo = {
        id: ID_BOOT,
        origemX: p.origem[0],
        origemZ: p.origem[1],
        semente: p.semente,
        ...(p.edicoes.length ? { edicoes: p.edicoes.map((e) => ({ ...e })) } : {}),
        ...(p.perfilFlora ? { perfilFlora: p.perfilFlora } : {}),
      };
      w.postMessage(pedido);
    } catch (err) {
      fechar(null, err instanceof Error ? err.message : String(err));
      return;
    }
    const limite = p.limiteMs ?? LIMITE_BOOT_MS;
    vigia = setTimeout(() => fechar(null, `sem resposta em ${Math.round(limite / 1000)} s`), limite);
  });
  return {
    dados,
    entregarWorker(): WorkerPreparo | null {
      if (entregue || !pronto) return null;
      entregue = true;
      return worker;
    },
  };
}
