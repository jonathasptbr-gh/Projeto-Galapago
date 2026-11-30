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

export interface PedidoPreparo {
  id: number;
  origemX: number;
  origemZ: number;
  semente: number;
}

const escopo = self as unknown as DedicatedWorkerGlobalScope;

escopo.onmessage = (ev: MessageEvent<PedidoPreparo>) => {
  const { id, origemX, origemZ, semente } = ev.data;
  const t0 = performance.now();
  const dados = prepararJanela(origemX, origemZ, semente);
  const ms = performance.now() - t0;
  escopo.postMessage({ id, dados, ms: Number(ms.toFixed(1)) }, buffersDePreparo(dados));
};
