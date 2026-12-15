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

import { buffersDePreparo, buffersDosChunks, prepararJanela, type DadosJanelaPreparados } from './sim/mapa/preparo';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import { novaMemoriaJanela, type MemoriaJanela } from './sim/mapa/janela';
import type { ResumoFlora } from './sim/flora_plano';
import estiloJson from './data/estilo.json';
import { lerEstilo } from './estilo';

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

/**
 * M-L4: memória entre pedidos — os chunks do mapa (até `TETO_CHUNKS_MEMORIA`,
 * ~0,9 MB) e o campo de relevo sem edições da última janela (~0,1 MB). Outra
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
  /** Perfil de flora (F1 oficial; ausente = flora-base): o mesmo da thread principal. */
  perfilFlora?: 'f1';
  /** M-L6: calcular também o estático da janela (banhado e água fixa). */
  estatico?: boolean;
  /**
   * M-L6: pedido só dos CHUNKS (os refeitos por uma cratera): a resposta
   * leva grama, margem, lâmina, flora e os chunks do mapa, sem mapa nem
   * vegetação da janela.
   */
  soChunks?: boolean;
}

/** Resposta de um pedido `soChunks`. */
export type DadosChunks = Pick<DadosJanelaPreparados, 'gramaChunks' | 'margens' | 'floras' | 'chunksMapa'>;

const escopo = self as unknown as DedicatedWorkerGlobalScope;

escopo.onmessage = (ev: MessageEvent<PedidoPreparo | MensagemResumoFlora>) => {
  if ('resumoFlora' in ev.data) {
    resumoFlora = ev.data.resumoFlora;
    return;
  }
  const { id, origemX, origemZ, semente, chunks, edicoes, perfilFlora, estatico, soChunks } = ev.data;
  const t0 = performance.now();
  if (!memoria || memoria.semente !== semente) memoria = novaMemoriaJanela(semente);
  const dados = prepararJanela(origemX, origemZ, semente, chunks, edicoes, perfilFlora, resumoFlora, { estatico: !!estatico && !soChunks, gramaPorChunk: !!soChunks, memoria, estiloGrama: ESTILO_GRAMA });
  const ms = performance.now() - t0;
  if (soChunks) {
    // Só o que é dos chunks: o mapa e a vegetação ficam (não atravessam).
    const parte: DadosChunks = { gramaChunks: dados.gramaChunks, margens: dados.margens, floras: dados.floras, chunksMapa: dados.chunksMapa };
    escopo.postMessage({ id, chunks: parte, ms: Number(ms.toFixed(1)) }, [...new Set(buffersDosChunks(parte))]);
    return;
  }
  escopo.postMessage({ id, dados, ms: Number(ms.toFixed(1)) }, buffersDePreparo(dados));
};
