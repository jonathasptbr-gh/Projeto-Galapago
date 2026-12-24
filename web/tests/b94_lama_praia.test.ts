import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { superficieDaJanela } from '../src/mundo_chunks';
import { banhadoDaJanela, cfgSuperficieDaJanela, praiaNoPonto, superficieEstaticaDaJanela, type EstaticoJanela } from '../src/sim/mapa/estatico_janela';
import { LARGURA_BANCO } from '../src/sim/mapa/hidrografia';
import { ladoDaCurva } from '../src/sim/mapa/margem_chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import type { VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import { Superficie, type SuperficieEstatica } from '../src/sim/superficie';

/**
 * B94: a lama do banhado (piso fixo da umidade) cobria o banco de cascalho e
 * cortava a praia numa borda quase reta. A mancha agora para na borda da praia.
 */
/** A faixa de cascalho pintada no chão (`largPraia`, no shader do terreno). */
const larguraDaPraia = (cascalho: number): number => 0.55 + LARGURA_BANCO * cascalho;
const SEM_PLANTAS = { arvores: [] } as unknown as VegetacaoMapa;
/** Entre os baixos do banhado o chão é só escuro: este é o piso dali. */
const SEM_MANCHA = superficieJson.umidade.banhado * superficieJson.umidade.banhado_entre;
/** Janelas em que um banco de cascalho cai dentro do banhado. */
const JANELAS: Array<[number, number, number]> = [[42, -112, -128], [7, -128, -256], [1, -144, -144], [3, 128, 128]];

describe('B94: a lama do banhado não cobre a praia', () => {
  let naCurva = 0;
  it.each(JANELAS)('semente %i, janela %i,%i: nenhum banco com mancha; longe dele, a de sempre', (s, ox, oz) => {
    const mapa = gerarJanela(ox, oz, s);
    const banhado = banhadoDaJanela(mapa)!;
    const depois = superficieEstaticaDaJanela(mapa, SEM_PLANTAS, banhado);
    const antes = Superficie.estaticoDe(cfgSuperficieDaJanela(mapa), { largura: mapa.largura, altura: mapa.altura, celulas: mapa.celulas, banhado }, 0);
    // A marcha não muda: só a mancha à vista.
    expect(depois.lama).toEqual(antes.lama);
    const porLinha = mapa.largura * 2;
    let cobria = 0, cobre = 0, longe = 0, mudouLonge = 0, semPraia = 0, mudouSemPraia = 0;
    for (let k = 0; k < antes.piso.length; k++) {
      if (!(antes.piso[k] > SEM_MANCHA + 0.1)) continue;
      const x = ox + ((k % porLinha) + 0.5) / 2, z = oz + (Math.floor(k / porLinha) + 0.5) / 2;
      const dist = -aguaComBordaEm(x, z, s).borda;
      const v = margemVivaDoRelevo(x, z, s), { cascalho } = v, lado = ladoDaCurva(v);
      if (cascalho === 0 && lado <= 0.1) {
        semPraia++;
        if (depois.piso[k] !== antes.piso[k]) mudouSemPraia++;
      }
      const curva = lado > 0.7 && dist > 0 && dist < 0.4 + 1.5;
      if (curva) naCurva++;
      if (curva || (cascalho > 0.5 && dist > 0 && dist < larguraDaPraia(cascalho))) {
        cobria++;
        if (depois.piso[k] > SEM_MANCHA + 0.01) cobre++;
      } else if (dist > larguraDaPraia(1) + 0.75) {
        longe++;
        if (depois.piso[k] !== antes.piso[k]) mudouLonge++;
      }
    }
    expect(cobria).toBeGreaterThan(5);
    expect(cobre).toBe(0);
    expect(longe).toBeGreaterThan(50);
    expect(mudouLonge).toBe(0);
    // Na beira sem praia a lama vai até a água.
    expect(semPraia).toBeGreaterThan(50);
    expect(mudouSemPraia).toBe(0);
  });

  it('a praia da curva de dentro, sem banco, também foi provada', () => {
    expect(naCurva).toBeGreaterThan(0);
  });

  it('depois de uma cratera a janela aproveita a lama do Worker, sem medir a praia de novo', () => {
    const [s, ox, oz] = JANELAS[0], mapa = gerarJanela(ox, oz, s), doWorker = superficieEstaticaDaJanela(mapa, SEM_PLANTAS);
    let medidas = 0;
    const nova = (deOutrosSelos?: SuperficieEstatica): Superficie => new Superficie(cfgSuperficieDaJanela(mapa), {
      largura: mapa.largura, altura: mapa.altura, celulas: mapa.celulas, banhado: banhadoDaJanela(mapa), deOutrosSelos,
      praia: (x, z) => { medidas++; return praiaNoPonto(x, z, s); },
    });
    const inteira = nova();
    expect(medidas).toBeGreaterThan(100);
    medidas = 0;
    const rapida = nova(doWorker);
    expect(medidas).toBe(0);
    expect(rapida.textura).toEqual(inteira.textura);
    const dentro = (x: Superficie): SuperficieEstatica => x as unknown as SuperficieEstatica;
    for (const k of ['lama', 'piso', 'exposicao'] as const) expect(dentro(rapida)[k]).toEqual(dentro(inteira)[k]);
    // e a janela do jogo entrega o do Worker, mesmo com os selos de antes
    const doJogo = superficieDaJanela(mapa, SEM_PLANTAS, { superficie: { ...doWorker, selos: 9 } } as EstaticoJanela);
    expect(dentro(doJogo).lama).toBe(doWorker.lama);
  });
});
