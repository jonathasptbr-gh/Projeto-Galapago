import { describe, expect, it } from 'vitest';
import terrenosJson from '../../dados/terrenos.json';
import aguaJson from '../../dados/agua.json';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import type { Terrenos } from '../src/sim/mundo';
import { campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, superficieDaJanela } from '../src/mundo_chunks';
import { aquecerTroca } from '../src/aquecer_troca';

/** L7 (item 4): o aquecimento da troca no boot só LÊ o estado do jogo. */
const TERRENOS = terrenosJson as unknown as Terrenos;

function assinatura(arrays: ArrayLike<number>[]): number[] {
  return arrays.map((a) => {
    let h = 0;
    for (let i = 0; i < a.length; i++) h = (h * 31 + Math.round(Number(a[i]) * 1e6)) | 0;
    return h;
  });
}

describe('aquecimento da troca', () => {
  it('roda as heranças sem mudar a janela atual', () => {
    const g = new GerenciadorJanela(0, 0, 42);
    const mapa = g.mapa;
    const veg = gerarVegetacaoDaJanela(mapa);
    const atual = {
      origem: { x: mapa.origem[0], y: mapa.origem[1] },
      mundo: mundoDaJanela(mapa, TERRENOS, veg),
      superficie: superficieDaJanela(mapa, veg),
      agua: campoAguaDaJanela(mapa, aguaJson),
    };
    const ler = (): number[] => assinatura([
      atual.superficie.textura, (atual.superficie as unknown as { umidade: Float32Array }).umidade, atual.agua.agua, atual.agua.umidade,
    ] as ArrayLike<number>[]);
    const antes = ler();
    const t1 = performance.now();
    const ms = aquecerTroca(atual, mapa, veg, {
      mundo: (m, v) => mundoDaJanela(m, TERRENOS, v),
      superficie: (m, v) => superficieDaJanela(m, v),
      agua: (m) => campoAguaDaJanela(m, aguaJson),
    });
    expect(ms).toBeGreaterThan(0);
    // Informativo: a 2ª rodada (código quente) contra a 1ª.
    const ms2 = aquecerTroca(atual, mapa, veg, {
      mundo: (m, v) => mundoDaJanela(m, TERRENOS, v),
      superficie: (m, v) => superficieDaJanela(m, v),
      agua: (m) => campoAguaDaJanela(m, aguaJson),
    });
    console.info(`[aquecer_troca] 1ª ${ms.toFixed(1)} ms · 2ª ${ms2.toFixed(1)} ms (${(performance.now() - t1).toFixed(0)} ms no total)`);
    expect(ler()).toEqual(antes);
  });
});
