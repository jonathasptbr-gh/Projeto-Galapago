/**
 * E3c — a ligação do DERRUBAR com o jogo (regra em `sim/derrubar.ts`, desenho
 * em `frutos_view.ts`). O `main` chama `bote` quando a rajada sai (VENTO) e
 * `quadro` a cada quadro; aqui moram o fruto do esbarrão, a crista da
 * rajada passando pelas árvores e os botões de teste de ⚙ › MEDIÇÃO E TESTES:
 * FRUTOS: TODOS MADUROS (TESTE), APODRECER FRUTOS DO CHÃO (TESTE) e DEVOLVER O QUE ELA COMEU (TESTE).
 */

import {
  apodrecerFrutosDoChao, arvoresDeFrutoPerto, balancarArvores, devolverComidos, estadoQuedaFrutos, refazerFrutos,
} from './frutos_view';
import { arvoreBatida, arvoresNaRajada } from './sim/derrubar';
import { E3C, FRUTOS_TESTE } from './sim/frutos';
import { MESMA_ARVORE_M, SOPRO_VIDA, frenteDoSopro } from './sim/sopro';

type Ponto = { x: number; z: number };

export interface QuedaDeFrutos {
  /** A rajada do bote saiu (VENTO): a linha do bote (m, cena). */
  bote(a: Ponto, b: Ponto): void;
  /** Um quadro: a base da árvore em que ela esbarrou agora (m, cena), ou `null`. */
  quadro(dt: number, batida: Ponto | null): void;
  /** Medição (registro). */
  estado(): { balancos: number; caidos: number; ultimo: string; rajada: boolean; maduros: boolean };
}

export function criarQuedaDeFrutos(o: {
  /** A fração do ano de agora, ou `null` sem relógio. */
  fracao: () => number | null;
}): QuedaDeFrutos {
  let rajada: { a: Ponto; b: Ponto; idade: number; ja: Set<string> } | null = null;
  return {
    bote(a, b) {
      rajada = { a: { ...a }, b: { ...b }, idade: 0, ja: new Set() };
    },
    quadro(dt, batida) {
      const fracao = o.fracao();
      if (fracao === null) return;
      if (rajada) {
        rajada.idade += Math.max(0, dt);
        const alcance = frenteDoSopro(rajada.idade);
        const meio = { x: (rajada.a.x + rajada.b.x) / 2, z: (rajada.a.z + rajada.b.z) / 2 };
        const meiaLinha = Math.hypot(rajada.b.x - rajada.a.x, rajada.b.z - rajada.a.z) / 2;
        const perto = arvoresDeFrutoPerto(meio.x, meio.z, meiaLinha + E3C.raio_sopro_m);
        const novas = arvoresNaRajada(rajada.a, rajada.b, alcance, perto, rajada.ja);
        if (novas.length) balancarArvores(novas, fracao, 'vento');
        if (rajada.idade >= SOPRO_VIDA || alcance > E3C.raio_sopro_m) rajada = null;
      }
      if (!batida) return;
      const a = arvoreBatida(batida, arvoresDeFrutoPerto(batida.x, batida.z, MESMA_ARVORE_M));
      if (!a) return;
      balancarArvores([a], fracao, 'corrida');
    },
    estado() {
      return { ...estadoQuedaFrutos, rajada: rajada !== null, maduros: FRUTOS_TESTE.maduros };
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
