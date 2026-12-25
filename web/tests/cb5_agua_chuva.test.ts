/**
 * CB5 — a chuva e a troca de janela: o nublado não molha, a água da cratera e a
 * da parte comum não mudam no quadro da troca, e a cheia refaz quem é ponte.
 */
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import climaJson from '../../dados/clima.json';
import { CHUVA_SEM_PINGO, chuvaQueCai } from '../src/sim/chuva_agua';
import { pontesMudaram, type ColisorMundo } from '../src/sim/contato';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { chuva } from './apoio/agua';

const L = 80;

describe('CB5 — o tempo nublado não é chuva', () => {
  it('só os climas de chuva têm água caindo', () => {
    const cai = Object.entries(climaJson.estados as Record<string, { precipitacao: number }>).filter(([, e]) => chuvaQueCai(e.precipitacao) > 0).map(([n]) => n).sort();
    expect(cai).toEqual(['chuva', 'garoa', 'tempestade']);
    expect(chuvaQueCai(CHUVA_SEM_PINGO + 0.01)).toBeCloseTo(CHUVA_SEM_PINGO + 0.01, 12);
  });
  it.each([42, 7])('semente %i: no nublado o solo e as poças da tempestade secam como no dia limpo', (s) => {
    const m = gerarJanela(32, -48, s), seca = campoAguaDaJanela(m, aguaJson), nublado = campoAguaDaJanela(m, aguaJson);
    for (const [g, depois] of [[seca, 0], [nublado, 0.05]] as const) {
      chuva(g, 0.95, 40);
      chuva(g, depois, 30);
    }
    expect(nublado.encharque).toBeCloseTo(seca.encharque, 9);
    expect(nublado.aguaNaTerra()).toBeCloseTo(seca.aguaNaTerra(), 3);
  });
});

describe('CB5 — a troca de janela não mexe na água da parte comum', () => {
  it.each([[42, 16, 0], [2024, 0, 16], [7, 16, 0], [99, -16, 0]])('semente %i, troca (%i, %i) depois da tempestade', (s, dx, dz) => {
    const a = campoAguaDaJanela(gerarJanela(0, 0, s), aguaJson);
    chuva(a, 0.95, 90);
    chuva(a, 0, 5);
    const b = campoAguaDaJanela(gerarJanela(dx, dz, s), aguaJson);
    b.copiarSobreposicaoDe(a, dx, dz);
    const antes = b.agua.slice();
    b.preencherFaixaNova(a, dx, dz);
    let mudou = 0, faixa = 0;
    for (let i = 0; i < b.agua.length; i++) {
      const x = (i % L) + dx, z = Math.floor(i / L) + dz;
      if (x >= 0 && z >= 0 && x < L && z < L) { if (Math.abs(b.agua[i] - antes[i]) > 0.02) mudou++; } else if (b.agua[i] > antes[i]) faixa++;
    }
    expect(mudou).toBe(0);
    expect(faixa).toBeGreaterThan(50);
  });
});

describe('CB5 — a cratera guarda as microdepressões do chão dela', () => {
  it.each([42, 7, 5])('semente %i: os bolsões depois do selo são os da janela refeita', (s) => {
    const m = gerarJanela(32, -48, s), g = campoAguaDaJanela(m, aguaJson), antes = g.bolsao!.slice();
    const selos = [[20, 20], [40, 30], [60, 55], [30, 62]].map(([i, j]) => ({ x: 32 + i + 0.5, z: -48 + j + 0.5, ...SELO_RELEVO.cratera }));
    for (let k = 0; k < selos.length; k++) {
      aplicarEdicoes(m.relevo!, selos.slice(0, k + 1));
      aguaSobreSelo(g, m, selos[k]);
    }
    const nova = campoAguaDaJanela(m, aguaJson);
    expect(Array.from(g.bolsao!)).toEqual(Array.from(nova.bolsao!));
    expect(Array.from(g.bolsao!)).not.toEqual(Array.from(antes));
  });
});

describe('CB5 — a cheia muda quem é ponte', () => {
  it('só a marca que mudou pede refazer', () => {
    const t = (ponte?: boolean) => ({ tipo: 'tronco', ponte }) as unknown as ColisorMundo;
    expect(pontesMudaram([t(), t(true)], [t(false), t(true)])).toBe(false);
    expect(pontesMudaram([t(), t(true)], [t(true), t(true)])).toBe(true);
    expect(pontesMudaram([t()], [t(), t()])).toBe(true);
  });
});
