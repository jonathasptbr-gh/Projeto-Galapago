/**
 * E3c — a ligação do DERRUBAR com o jogo (regra em `sim/derrubar.ts`, desenho
 * em `frutos_view.ts`). O `main` chama
 * `quadro` a cada quadro; aqui moram o fruto do esbarrão e os botões de teste de ⚙ › MEDIÇÃO E TESTES:
 * FRUTOS: TODOS MADUROS (TESTE), APODRECER FRUTOS DO CHÃO (TESTE) e DEVOLVER O QUE ELA COMEU (TESTE).
 */

import {
  apodrecerFrutosDoChao, arvoresDeFrutoPerto, balancarArvores, devolverComidos, estadoQuedaFrutos, refazerFrutos,
} from './frutos_view';
import { arvoreBatida } from './sim/derrubar';
import { FRUTOS_TESTE } from './sim/frutos';
import { MESMA_ARVORE_M } from './sim/sopro';

type Ponto = { x: number; z: number };

export interface QuedaDeFrutos {
  /** Um quadro: a base da árvore em que ela esbarrou agora (m, cena), ou `null`. */
  quadro(batida: Ponto | null): void;
  /** Medição (registro). */
  estado(): { balancos: number; caidos: number; ultimo: string; maduros: boolean };
}

export function criarQuedaDeFrutos(o: {
  /** A fração do ano de agora, ou `null` sem relógio. */
  fracao: () => number | null;
}): QuedaDeFrutos {
  return {
    quadro(batida) {
      const fracao = o.fracao();
      if (fracao === null || !batida) return;
      const a = arvoreBatida(batida, arvoresDeFrutoPerto(batida.x, batida.z, MESMA_ARVORE_M));
      if (!a) return;
      balancarArvores([a], fracao, 'corrida');
    },
    estado() {
      return { ...estadoQuedaFrutos, maduros: FRUTOS_TESTE.maduros };
    },
  };
}

/** Liga os botões de teste dos frutos (⚙ › MEDIÇÃO E TESTES). */
export function ligarBotoesFrutos(fracao: () => number | null): void {
  const maduros = document.getElementById('frutosMaduros');
  const podres = document.getElementById('frutosApodrecer');
  const pintar = (): void => {
    if (maduros) {
      maduros.textContent = `FRUTOS: ${FRUTOS_TESTE.maduros ? 'TODOS MADUROS' : 'CALENDÁRIO'} (TESTE)`;
      maduros.classList.toggle('on', FRUTOS_TESTE.maduros);
    }
  };
  maduros?.addEventListener('click', () => {
    FRUTOS_TESTE.maduros = !FRUTOS_TESTE.maduros;
    refazerFrutos();
    pintar();
  });
  podres?.addEventListener('click', () => {
    if (!podres) return;
    const f = fracao();
    if (f === null) return;
    const n = apodrecerFrutosDoChao(f);
    podres.textContent = `APODRECER FRUTOS DO CHÃO (TESTE): ${n}`;
  });
  const comidos = document.getElementById('frutosDevolver');
  comidos?.addEventListener('click', () => {
    comidos.textContent = `DEVOLVER O QUE ELA COMEU (TESTE): ${devolverComidos()}`;
  });
  pintar();
}
