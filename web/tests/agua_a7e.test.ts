import { describe, expect, it } from 'vitest';
import aguaJson from '../src/data/agua.json';
import terrenosJson from '../src/data/terrenos.json';
import { Agua } from '../src/sim/agua';
import {
  CHEIA_DESCE_S, CHEIA_MAX, CHEIA_SOBE_S, ENCHARCA_S, alvoCheia, atualizarCheia, chover, degrauCheia, pesoCheia,
} from '../src/sim/chuva_agua';
import { gerarJanela } from '../src/sim/mapa/janela';
import { herdarSobreposicao } from '../src/sim/continuidade';
import type { Terrenos } from '../src/sim/mundo';
import {
  campoAguaDaJanela, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo, superficieDaJanela,
} from '../src/mundo_chunks';

function chuva(g: Agua, intensidade: number, segundos: number, passo = { n: 0 }): void {
  for (let k = 0; k < Math.round(segundos * 30); k++) {
    chover(g, intensidade, 1 / 30, passo.n++);
    g.passo(1 / 30);
  }
}

/** Rio fixo na coluna x = 0 (nível 0,3) e a margem subindo 0,05 por célula. */
function margem(enche = true): Agua {
  const g = new Agua(8, 3);
  for (let z = 0; z < 3; z++) {
    g.definirChao({ x: 0, y: z }, 0);
    for (let x = 1; x < 8; x++) g.definirChao({ x, y: z }, 0.25 + x * 0.05);
    g.rio({ x: 0, y: z }, 0.3, { x: 0, y: 1 }, 0.5, enche);
  }
  return g;
}

describe('A7e — cheia dos rios e lagos', () => {
  it('só sobe com o solo quase encharcado em chuva forte; chuva comum sobe pouco', () => {
    expect(alvoCheia(0.6, 1)).toBe(0);
    expect(alvoCheia(1, 0.2)).toBe(0);
    expect(alvoCheia(1, 1)).toBe(1);
    expect(alvoCheia(1, 0.55)).toBeGreaterThan(0.2);
    expect(alvoCheia(1, 0.55)).toBeLessThan(0.4);
    // Devagar para subir e mais devagar para baixar.
    let c = 0;
    for (let k = 0; k < (CHEIA_SOBE_S / 2) * 30; k++) c = atualizarCheia(c, 1, 1, 1 / 30);
    expect(c).toBeCloseTo(0.5, 3);
    for (let k = 0; k < (CHEIA_DESCE_S / 4) * 30; k++) c = atualizarCheia(c, 0.5, 0, 1 / 30);
    expect(c).toBeCloseTo(0.25, 3);
    expect(CHEIA_DESCE_S).toBeGreaterThan(CHEIA_SOBE_S);
    expect(atualizarCheia(Number.NaN, 1, 1, Number.NaN)).toBe(0);
    // A lâmina da grade toma o rio a partir de ~1 cm de subida.
    expect(pesoCheia(0)).toBe(0);
    expect(pesoCheia(0.03)).toBe(1);
    expect(degrauCheia(0.0071)).toBeCloseTo(0.008, 9);
  });

  it('o rio sobe, transborda na margem baixa e a água volta para ele quando baixa', () => {
    const g = margem();
    g.aplicarCheia(0.12);
    expect(g.sobeCheia).toBe(0.12);
    expect(g.agua[0]).toBeCloseTo(0.42, 6);
    for (let k = 0; k < 20 * 30; k++) g.passo(1 / 30);
    // Superfície do rio 0,42: a margem em 0,30 e 0,35 alaga até lá; a de 0,45, não.
    const sup = (x: number) => g.chao[g.indice({ x, y: 1 })] + g.agua[g.indice({ x, y: 1 })];
    expect(sup(1)).toBeCloseTo(0.42, 2);
    expect(sup(2)).toBeCloseTo(0.42, 2);
    expect(g.agua[g.indice({ x: 4, y: 1 })]).toBeLessThan(0.001);
    // A cheia baixa: a água acima do rio escorre de volta para ele.
    g.aplicarCheia(0);
    expect(g.agua[0]).toBeCloseTo(0.3, 6);
    for (let k = 0; k < 20 * 30; k++) g.passo(1 / 30);
    expect(g.agua[g.indice({ x: 2, y: 1 })]).toBeLessThan(0.04);
  });

  it('o mar (célula fixa sem `enche`) não sobe nem transborda', () => {
    const g = margem(false);
    g.aplicarCheia(0.12);
    expect(g.agua[0]).toBeCloseTo(0.3, 6);
    for (let k = 0; k < 5 * 30; k++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(0.9, 4);
  });

  it('soltar o trecho (rio interativo) tira a célula da cheia', () => {
    const g = margem();
    expect(g.soltar({ x: 0, y: 1 })).toBe(true);
    expect(g.rioDeCheia.has(g.indice({ x: 0, y: 1 }))).toBe(false);
    expect(g.rioDeCheia.size).toBe(2);
  });
});

describe('A7e — janela real (semente 42)', () => {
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
  function medir(g: Agua) {
    let terra = 0, funda = 0, maior = 0, total = 0;
    for (let i = 0; i < g.agua.length; i++) {
      if (g.rios.has(i)) continue;
      terra++;
      total += g.agua[i];
      if (g.agua[i] > 0.05) funda++;
      maior = Math.max(maior, g.agua[i]);
    }
    return { funda: funda / terra, maior, total };
  }

  it('tempestade de 150 s: o rio sobe ~15 cm sem afogar o mapa; sem chuva volta ao normal', () => {
    const a = janela(OX, OZ);
    expect(a.agua.rioDeCheia.size).toBeGreaterThan(100);
    const passo = { n: 0 };
    chuva(a.agua, 0.95, ENCHARCA_S * 0.6, passo);
    expect(a.agua.sobeCheia).toBe(0); // antes de encharcar, nada
    chuva(a.agua, 0.95, 150 - ENCHARCA_S * 0.6, passo);
    expect(a.agua.sobeCheia).toBeGreaterThan(CHEIA_MAX * 0.9);
    const m = medir(a.agua);
    expect(m.funda).toBeLessThan(0.15);
    expect(m.maior).toBeLessThan(0.45);
    // A janela nova chega com o rio no mesmo nível.
    const b = janela(OX + 16, OZ);
    herdarSobreposicao(a, b);
    expect(b.agua.cheia).toBe(a.agua.cheia);
    expect(b.agua.sobeCheia).toBe(a.agua.sobeCheia);
    // Cinco minutos sem chuva: a cheia baixou e a margem secou.
    chuva(a.agua, 0, 300, passo);
    expect(a.agua.sobeCheia).toBe(0);
    expect(medir(a.agua).total).toBeLessThan(m.total * 0.05);
  });
});
