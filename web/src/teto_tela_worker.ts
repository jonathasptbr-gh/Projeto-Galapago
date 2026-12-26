/**
 * TETO DA TELA: o quadradinho desenhado num Worker, com `OffscreenCanvas`, longe da thread da página. Recebe o
 * canvas, e depois `andar` e `parar`; ao parar, devolve a hora de cada quadro e a de agora, na escala dele.
 */
import { pintarPasso } from './sim/teto_tela';

export type PedidoDoTeto = { canvas: OffscreenCanvas } | { andar: boolean };
export interface QuadrosDoWorker { tempos: number[]; agora: number }

const estaThread = self as unknown as DedicatedWorkerGlobalScope;
let desenho: OffscreenCanvasRenderingContext2D | null = null;
let andando = false;
let tempos: number[] = [];

function passo(t: number): void {
  if (!andando || !desenho) return;
  tempos.push(t);
  pintarPasso(desenho, desenho.canvas.width, tempos.length);
  estaThread.requestAnimationFrame(passo);
}

estaThread.onmessage = (ev: MessageEvent<PedidoDoTeto>) => {
  if ('canvas' in ev.data) {
    desenho = ev.data.canvas.getContext('2d');
    return;
  }
  andando = ev.data.andar;
  if (andando) {
    tempos = [];
    estaThread.requestAnimationFrame(passo);
  } else estaThread.postMessage({ tempos, agora: performance.now() } satisfies QuadrosDoWorker);
};
