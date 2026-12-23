/**
 * WORKER DA PRÉ-CONSTRUÇÃO — o trabalho puro da janela seguinte fora do quadro.
 *
 * Recebe `{ id, origemX, origemZ, semente }`, chama `prepararJanela` (mapa +
 * vegetação + campos da grama + matrizes da grama) e devolve os dados com os
 * buffers tipados TRANSFERIDOS (sem cópia). Nada de `three` nem DOM aqui: é a
 * mesma simulação pura que o fallback síncrono usa, então o resultado é
 * byte a byte o mesmo.
 */

/// <reference lib="webworker" />

import {
  ParesGuardados,
  buffersDePreparo,
  buffersDosChunks,
  chaveDoPar,
  prepararJanela,
  type DadosJanelaPreparados,
} from './sim/mapa/preparo';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import { novaMemoriaJanela, type MemoriaJanela } from './sim/mapa/janela';
import type { ResumoFlora } from './sim/flora_plano';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from './estilo';
import { definirFatorChaoMata } from './sim/chao_mata';
import { ARVORE_CAIDA } from './sim/arvore_deitada';
import { MONTANHA } from './sim/mapa/montanha';
import { SERRA_VIVA } from './sim/mapa/serra_viva';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from './sim/mapa/relevo_opcao';
import { formasDaMontanha, receberFormas, type FormasDaMontanha } from './sim/mapa/formacoes_montanha';

import { URZE } from './sim/urze';

/**
 * L2.3: os números do estilo do chão, lidos do MESMO `estilo.json` pela MESMA
 * `lerEstilo` da cena (`mundo_chunks`): a grama sai daqui com o estilo por
 * instância. A vista confere os números (`mesmoEstilo`) e refaz se não baterem.
 */
const ESTILO_GRAMA = lerEstilo(estiloJson).chao;

/**
 * Resumo do asset da flora (nomes das malhas e triângulos), mandado UMA vez
 * pela thread principal quando o asset carrega. Sem ele o Worker não planeja a
 * flora e a cena faz no quadro (caminho de reserva).
 */
export interface MensagemResumoFlora {
  resumoFlora: ResumoFlora;
}
let resumoFlora: ResumoFlora | undefined;

/** FL1: o fator do chão da mata da thread principal (`sim/chao_mata`), mandado quando o Worker nasce. */
export interface MensagemChaoMata {
  fatorChaoMata: number;
}

/** M0, MA3 e RT8: as opções que mudam o mundo (MONTANHA, URZE, SERRA VIVA, RELEVO NOVO, MARGEM SEGUE O CHÃO e MARGEM FIRME) da thread principal, mandadas quando o Worker nasce. */
export interface MensagemMontanha {
  montanhaLigada: boolean;
  urzeFora: boolean;
  serraViva: boolean;
  relevoNovo: boolean;
  margemNoChao: boolean;
  margemFirme: boolean;
}

/** R37: a opção ÁRVORE CAÍDA da thread principal, mandada quando o Worker nasce. */
export interface MensagemArvoreCaida {
  arvoreCaidaNova: boolean;
}

/** MA4: pede as formas da montanha da semente (o plano leva segundos); a resposta é uma `MensagemFormas`. */
export interface PedidoFormas { formasDe: number }
/** MA4: as formas prontas: a resposta do pedido, e o que a thread principal repassa aos outros Workers. */
export interface MensagemFormas { semente: number; formas: FormasDaMontanha }

/**
 * M-L4: memória entre pedidos — os chunks do mapa (até `TETO_CHUNKS_MEMORIA`,
 * ~0,5 MB) e o campo de relevo sem edições da última janela (~0,1 MB). Outra
 * semente começa uma nova.
 */
let memoria: MemoriaJanela | null = null;

export interface PedidoPreparo {
  id: number;
  origemX: number;
  origemZ: number;
  semente: number;
  /**
   * Chunks cuja grama a cena ainda não tem (2026-12-03). Ausente: os 25 da
   * janela. Os que a cena já guarda não são refeitos.
   */
  chunks?: Array<[number, number]>;
  /** T6: selos de cratera/aterro já feitos (a thread principal soma os que vierem depois). */
  edicoes?: EdicaoRelevo[];
  /** M-L6: calcular também o estático da janela (banhado e água fixa). */
  estatico?: boolean;
  /**
   * M-L6: pedido só dos CHUNKS (os refeitos por uma cratera): a resposta
   * leva grama, margem, lâmina, flora e os chunks do mapa, sem mapa nem
   * vegetação da janela.
   */
  soChunks?: boolean;
  /**
   * L4 (fila por chunk): `false` = a resposta não leva os dados da JANELA
   * (mapa, vegetação, estático), só os dos chunks pedidos (como `soChunks`,
   * mas com a grama numa região só). Ausente: `true`, como antes.
   */
  janela?: boolean;
  /**
   * RV1: aquecimento do Worker de socorro no boot. Prepara a janela (JIT e
   * memória da semente quentes) e responde só `{ id, ms }`: nada atravessa
   * para a thread principal e o par não fica guardado.
   */
  aquecer?: boolean;
}

/** Resposta de um pedido `soChunks` (ou `janela: false`). */
export type DadosChunks = Pick<DadosJanelaPreparados, 'gramaChunks' | 'margens' | 'floras' | 'chunksMapa'>;

/**
 * L4: os últimos pares (mapa já com os selos, vegetação) por chave `origem +
 * número de selos` (e semente), até `TETO_PARES_WORKER`
 * (LRU): o pedido seguinte de chunks de W1 ou de W2 não gera o mapa de novo,
 * mesmo com o pedido da outra janela no meio.
 */
const pares = new ParesGuardados<{ mapa: DadosJanelaPreparados['mapa']; vegetacao: DadosJanelaPreparados['vegetacao'] }>();

const escopo = self as unknown as DedicatedWorkerGlobalScope;

escopo.onmessage = (ev: MessageEvent<PedidoPreparo | MensagemResumoFlora | MensagemChaoMata | MensagemMontanha | MensagemArvoreCaida | PedidoFormas | MensagemFormas>) => {
  if ('formasDe' in ev.data) {
    const semente = ev.data.formasDe;
    escopo.postMessage({ semente, formas: formasDaMontanha(semente) } satisfies MensagemFormas);
    return;
  }
  if ('formas' in ev.data) {
    receberFormas(ev.data.semente, ev.data.formas);
    return;
  }
  if ('resumoFlora' in ev.data) {
    resumoFlora = ev.data.resumoFlora;
    return;
  }
  if ('fatorChaoMata' in ev.data) {
    definirFatorChaoMata(ev.data.fatorChaoMata);
    return;
  }
  if ('montanhaLigada' in ev.data) {
    MONTANHA.ligada = ev.data.montanhaLigada;
    URZE.fora = ev.data.urzeFora;
    SERRA_VIVA.ligada = ev.data.serraViva;
    RELEVO_NOVO.ligada = ev.data.relevoNovo;
    MARGEM_NO_CHAO.ligada = ev.data.margemNoChao;
    MARGEM_FIRME.ligada = ev.data.margemFirme;
    return;
  }
  if ('arvoreCaidaNova' in ev.data) {
    ARVORE_CAIDA.nova = ev.data.arvoreCaidaNova;
    return;
  }
  const { id, origemX, origemZ, semente, chunks, edicoes, estatico, soChunks } = ev.data;
  const janela = !soChunks && ev.data.janela !== false;
  const t0 = performance.now();
  if (!memoria || memoria.semente !== semente) memoria = novaMemoriaJanela(semente);
  const chave = chaveDoPar(semente, origemX, origemZ, edicoes?.length ?? 0);
  const reuso = pares.pegar(chave);
  const dados = prepararJanela(origemX, origemZ, semente, chunks, edicoes, resumoFlora, { estatico: !!estatico && janela, gramaPorChunk: !!soChunks, memoria, estiloGrama: ESTILO_GRAMA, ...(reuso ? { par: reuso } : {}) });
  const ms = performance.now() - t0;
  if (ev.data.aquecer) {
    escopo.postMessage({ id, ms: Number(ms.toFixed(1)) });
    return;
  }
  // O mapa fica guardado: na resposta da janela os buffers dele são copiados.
  pares.guardar(chave, { mapa: dados.mapa, vegetacao: dados.vegetacao });
  if (!janela) {
    // Só o que é dos chunks: o mapa e a vegetação ficam (não atravessam).
    const parte: DadosChunks = { gramaChunks: dados.gramaChunks, margens: dados.margens, floras: dados.floras, chunksMapa: dados.chunksMapa };
    escopo.postMessage({ id, chunks: parte, ms: Number(ms.toFixed(1)) }, [...new Set(buffersDosChunks(parte))]);
    return;
  }
  escopo.postMessage({ id, dados, ms: Number(ms.toFixed(1)) }, buffersDePreparo(dados));
};
