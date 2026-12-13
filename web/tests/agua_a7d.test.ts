import { describe, expect, it } from 'vitest';
import aguaJson from '../src/data/agua.json';
import terrenosJson from '../src/data/terrenos.json';
import { Agua, EVAPORA, EVAPORA_ENCHARCADO } from '../src/sim/agua';
import {
  BOLSAO_MAX, CICLO_CHUVA, ENCHARCA_S, ESCOA_MAX, RAIO_SEM_BOLSAO, SECA_SOLO_S, TETO_CHUVA,
  atualizarEncharque, bolsoesDaJanela, capacidadeBolsao, chover, escoamento, fatorBolsao, pulsoChuva, tetoChuva,
} from '../src/sim/chuva_agua';
import { gerarJanela } from '../src/sim/mapa/janela';
import { herdarSobreposicao } from '../src/sim/continuidade';
import type { Terrenos } from '../src/sim/mundo';
import {
  campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo, superficieDaJanela,
} from '../src/mundo_chunks';

/** `segundos` de chuva (ou sem chuva, intensidade 0) a 30 passos por segundo. */
function chuva(g: Agua, intensidade: number, segundos: number, passo = { n: 0 }): void {
  for (let k = 0; k < Math.round(segundos * 30); k++) {
    chover(g, intensidade, 1 / 30, passo.n++);
    g.passo(1 / 30);
  }
}

/** Bacia rasa em x = 6 (o chão sobe 0,05 por célula para os lados). */
function bacia(largura = 13, altura = 5): Agua {
  const g = new Agua(largura, altura);
  for (let z = 0; z < altura; z++) for (let x = 0; x < largura; x++) {
    g.definirChao({ x, y: z }, Math.abs(x - 6) * 0.05 + Math.abs(z - 2) * 0.05);
  }
  return g;
}

describe('A7d — o solo absorve: chão molhado, poça rasa, alagamento', () => {
  it('o encharque sobe com a chuva e seca sem ela; a chuva só corre com o solo encharcado', () => {
    let s = 0;
    for (let k = 0; k < ENCHARCA_S * 30; k++) s = atualizarEncharque(s, 1, 1 / 30);
    expect(s).toBeCloseTo(1, 6);
    for (let k = 0; k < (SECA_SOLO_S / 2) * 30; k++) s = atualizarEncharque(s, 0, 1 / 30);
    expect(s).toBeCloseTo(0.5, 6);
    expect(atualizarEncharque(Number.NaN, 1, Number.NaN)).toBe(0);
    // Três estágios: seco absorve tudo; as poças rasas antes do alagamento.
    expect(escoamento(0.4)).toBe(0);
    expect(fatorBolsao(0.4)).toBeGreaterThan(0.5);
    expect(escoamento(1)).toBeCloseTo(ESCOA_MAX, 9);
    expect(ESCOA_MAX).toBeLessThan(0.5);
  });

  it('nos primeiros segundos de chuva o chão absorve: nada empoça, nem na bacia', () => {
    const g = bacia();
    chuva(g, 1, 10);
    expect(g.total()).toBe(0);
    expect(g.encharque).toBeCloseTo(10 / ENCHARCA_S, 3);
  });

  it('a microdepressão junta a chuva dela e das vizinhas até a borda, e não transborda', () => {
    const g = new Agua(9, 9);
    const cap = new Float32Array(81);
    cap[4 * 9 + 4] = BOLSAO_MAX;
    g.bolsao = cap;
    g.encharque = 0.45; // poças rasas sim, escoamento ainda não
    const pulso = pulsoChuva(1, 1 / 30);
    for (let k = 0; k < CICLO_CHUVA; k++) chover(g, 1, 1 / 30, k);
    // Ela e as quatro vizinhas: cinco pulsos por ciclo.
    expect(g.agua[4 * 9 + 4]).toBeCloseTo(5 * pulso, 9);
    // Dois minutos só de poça rasa (o solo ainda absorve o resto).
    for (let k = 0; k < 120 * 30; k++) {
      g.chuvaEmFaixa(k % CICLO_CHUVA, CICLO_CHUVA, pulso, 0, 1);
      g.passo(1 / 30);
    }
    expect(g.agua[4 * 9 + 4]).toBeLessThanOrEqual(BOLSAO_MAX + 1e-6);
    expect(g.agua[4 * 9 + 4]).toBeGreaterThan(BOLSAO_MAX * 0.95);
    // Mais funda que ESCOA_MIN e mesmo assim parada: não transborda.
    for (const v of [3 * 9 + 4, 5 * 9 + 4, 4 * 9 + 3, 4 * 9 + 5, 0]) expect(g.agua[v]).toBe(0);
  });

  it('a chuva guardada tem teto: a tempestade longa não alaga sem fim', () => {
    const g = bacia(41, 41);
    const teto = tetoChuva(1, g.celulasTerra());
    expect(teto).toBeCloseTo(TETO_CHUVA * 41 * 41, 6);
    chuva(g, 1, 120);
    const aos120 = g.total();
    chuva(g, 1, 480);
    // Não passa do teto (mais um pulso de folga) e não cresce mais.
    expect(g.retido).toBeLessThanOrEqual(teto + 41 * 41 * pulsoChuva(1, 1 / 30));
    expect(g.total()).toBeLessThanOrEqual(aos120 * 1.05 + 1e-6);
    // Chuva mais fraca, teto mais baixo.
    expect(tetoChuva(0.55, 100)).toBeCloseTo(0.55 * tetoChuva(1, 100), 9);
  });

  it('a chuva guardada cai com o que a terra perde; com o solo encharcado a água parada seca devagar', () => {
    const g = new Agua(5, 5);
    g.definirAgua({ x: 2, y: 2 }, 0.02);
    g.retido = 0.01;
    g.encharque = 1;
    g.passo(1);
    expect(g.agua[12]).toBeCloseTo(0.02 - EVAPORA * EVAPORA_ENCHARCADO, 6);
    expect(g.retido).toBeCloseTo(0.01 * g.agua[12] / 0.02, 6);
    const seco = new Agua(5, 5);
    seco.definirAgua({ x: 2, y: 2 }, 0.02);
    seco.passo(1);
    expect(seco.agua[12]).toBeCloseTo(0.02 - EVAPORA, 6);
  });
});

describe('A7d — microdepressões do mundo', () => {
  it('a capacidade é do ponto de mundo (igual em qualquer janela) e some na encosta', () => {
    let com = 0;
    for (let z = 0; z < 60; z++) for (let x = 0; x < 60; x++) {
      const c = capacidadeBolsao(x + 0.5, z + 0.5, 42, 0);
      expect(c).toBe(capacidadeBolsao(x + 0.5, z + 0.5, 42, 0));
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(BOLSAO_MAX);
      expect(capacidadeBolsao(x + 0.5, z + 0.5, 42, 0.2)).toBe(0);
      if (c > 0.005) com++;
    }
    // Manchas isoladas: uma minoria do chão.
    expect(com / 3600).toBeGreaterThan(0.03);
    expect(com / 3600).toBeLessThan(0.3);
  });

  it('a janela real tem poças rasas, mas não no rio nem na beira dele', () => {
    const [ox, oz] = origemDoSelo(42);
    const g = campoAguaDaJanela(gerarJanela(ox, oz, 42), aguaJson);
    expect(g.bolsao).not.toBeNull();
    const cap = g.bolsao!;
    let com = 0;
    for (let i = 0; i < cap.length; i++) {
      if (!(cap[i] > 0)) continue;
      com++;
      const x = i % g.largura, z = (i - x) / g.largura;
      for (let dz = -RAIO_SEM_BOLSAO; dz <= RAIO_SEM_BOLSAO; dz++) for (let dx = -RAIO_SEM_BOLSAO; dx <= RAIO_SEM_BOLSAO; dx++) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= g.largura || zz >= g.altura) continue;
        expect(g.rios.has(zz * g.largura + xx)).toBe(false);
      }
    }
    expect(com).toBeGreaterThan(100);
    // O campo de antes da janela é o mesmo do ponto de mundo.
    expect(bolsoesDaJanela(g, { x: ox, y: oz }, 42)).toEqual(cap);
  });
});

describe('A7d — janela real: alagamento limitado e faixa nova já alagada', () => {
  const TERRENOS = terrenosJson as unknown as Terrenos;
  const [OX, OZ] = origemDoSelo(42);
  function janela(ox: number, oz: number) {
    const mapa = gerarJanela(ox, oz, 42);
    const v = gerarVegetacaoDaJanela(mapa);
    return {
      origem: { x: mapa.origem[0], y: mapa.origem[1] },
      mundo: mundoDaJanela(mapa, TERRENOS, v),
      superficie: superficieDaJanela(mapa, v),
      agua: campoAguaDaJanela(mapa, aguaJson),
    };
  }
  function medir(g: Agua, filtro: (x: number) => boolean) {
    let terra = 0, molhada = 0, funda = 0, maior = 0;
    for (let i = 0; i < g.agua.length; i++) {
      const x = i % g.largura;
      if (g.rios.has(i) || !filtro(x)) continue;
      terra++;
      if (g.agua[i] > 0.006) molhada++;
      if (g.agua[i] > 0.05) funda++;
      maior = Math.max(maior, g.agua[i]);
    }
    return { molhada: molhada / terra, funda: funda / terra, maior };
  }

  it('150 s de tempestade: poças e alagamento, sem cobrir o mapa (antes: 29% fundo, 0,9 u)', () => {
    const a = janela(OX, OZ);
    chuva(a.agua, 1, 150);
    const m = medir(a.agua, () => true);
    expect(m.molhada).toBeGreaterThan(0.1);
    expect(m.funda).toBeLessThan(0.15);
    expect(m.maior).toBeLessThan(0.4);

    // Andando na chuva: a faixa nova chega com poças e alagamento, não seca.
    const b = janela(OX + 16, OZ);
    herdarSobreposicao(a, b);
    expect(b.agua.encharque).toBe(a.agua.encharque);
    const faixa = medir(b.agua, (x) => x >= b.agua.largura - 16);
    const comum = medir(b.agua, (x) => x < b.agua.largura - 16);
    expect(faixa.molhada).toBeGreaterThan(comum.molhada * 0.35);
    // A chuva guardada chega às bacias da faixa já no nível (B1): há água
    // funda, mas nenhum ponto acima do resto da janela (antes, 7,5 u³ numa
    // célula só — a "nascente" — e o que passa do nível do rio é sorvido).
    expect(faixa.funda).toBeGreaterThan(0);
    expect(faixa.maior).toBeLessThanOrEqual(comum.maior + 0.01);
    chuva(b.agua, 1, 5);
    const depois = medir(b.agua, (x) => x >= b.agua.largura - 16);
    expect(depois.molhada).toBeGreaterThan(comum.molhada * 0.35);
    expect(depois.funda).toBeGreaterThan(0);
  });
});
