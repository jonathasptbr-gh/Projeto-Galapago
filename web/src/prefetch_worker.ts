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

import { buffersDePreparo, prepararJanela } from './sim/mapa/preparo';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { ResumoFlora } from './sim/flora_plano';

/**
 * Resumo do asset da flora (nomes das malhas e triângulos), mandado UMA vez
 * pela thread principal quando o asset carrega. Sem ele o Worker não planeja a
 * flora e a cena faz no quadro (caminho de reserva).
 */
export interface MensagemResumoFlora {
  resumoFlora: ResumoFlora;
}
let resumoFlora: ResumoFlora | undefined;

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
}

const escopo = self as unknown as DedicatedWorkerGlobalScope;

escopo.onmessage = (ev: MessageEvent<PedidoPreparo | MensagemResumoFlora>) => {
  if ('resumoFlora' in ev.data) {
    resumoFlora = ev.data.resumoFlora;
    return;
  }
  const { id, origemX, origemZ, semente, chunks, edicoes, perfilFlora } = ev.data;
  const t0 = performance.now();
  const dados = prepararJanela(origemX, origemZ, semente, chunks, edicoes, perfilFlora, resumoFlora);
  const ms = performance.now() - t0;
  escopo.postMessage({ id, dados, ms: Number(ms.toFixed(1)) }, buffersDePreparo(dados));
};
