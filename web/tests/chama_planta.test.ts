import { describe, expect, it } from 'vitest';
import { ChaoDaChama } from '../src/sim/chama';
import { alturaDaArvore, alturaDaPlanta } from '../src/sim/chama_altura';
import { type CorpoEmChamas, PlantasEmChamas, forcaDoArbusto, partesDaArvore } from '../src/sim/chama_planta';
import { ABRIGO_DE_PEDRA, type PlantaChao } from '../src/sim/mapa/mancha_contato';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { type FogoFalso, fogoFalso } from './apoio/chama_palco';

const L = 80, LUGARES = [[40.5, 40.5], [12.3, 61.8], [66.1, 20.4], [33.7, 8.2], [5.5, 5.5]] as const, QUEIMA = Array.from({ length: 101 }, (_, i) => i / 100);
const arvoreEm = (x: number, z: number, mais: Partial<ArvoreMapa> = {}): ArvoreMapa => ({ x, z, especie: 'mata', altura: 1.15, raio: 1.4, ...mais }) as ArvoreMapa;
const arbustoEm = (x: number, z: number, raio = 0.8, especie = 'azevinho'): PlantaChao => ({ x, z, raio, especie }) as PlantaChao;
/** O corpo das plantas que já queimaram `foi` (0..1), com o calor cheio ou o dado. */
function corpos({ arvores = [] as ArvoreMapa[], plantas = [] as PlantaChao[], foi = 0, calor = 1, fogo = undefined as FogoFalso | undefined, chao = (_x: number, _z: number): number => 0 } = {}): CorpoEmChamas[] {
  const f = fogo ?? fogoFalso(L, L), p = new PlantasEmChamas();
  for (const [lista, camada] of [[arvores, 'arvore'], [plantas, 'arbusto']] as const) for (const { x, z } of lista) {
    const i = (Math.floor(z) - f.origem[1]) * L + Math.floor(x) - f.origem[0];
    f.calor[i] = calor; f.acesas[i] = 7; f.carga[camada][i] = 1; f.resta[camada][i] = 1 - foi;
  }
  p.lugar(f, arvores, plantas);
  return p.corpos(f, new ChaoDaChama(L, L, f.origem, chao));
}

it('na encosta a chama nasce no pé da planta, e não no canto da célula', () => {
  const chao = (x: number, z: number): number => 0.8 * x - 0.5 * z;
  for (const [x, z] of [[40.9, 40.1], [12.1, 61.9], [66.5, 20.5]]) for (const planta of [{ plantas: [arbustoEm(x, z)] }, { arvores: [arvoreEm(x, z)], foi: 0.3 }]) expect(corpos({ ...planta, chao })[0].y).toBeCloseTo(chao(x, z), 2);
});

describe('a chama da árvore', () => {
  it('sobe o tronco, toma a folha, e a folha acaba antes da madeira, que segue forte até quase o fim', () => {
    const fim = (k: 'folha' | 'madeira'): number => QUEIMA.filter((f) => partesDaArvore(f)[k] > 0.05).pop()!;
    expect(partesDaArvore(0.01).folha).toBe(0);
    expect(partesDaArvore(0.25).folha).toBe(1);
    expect(fim('folha')).toBeLessThan(0.75);
    expect(fim('madeira')).toBeGreaterThan(0.9);
    expect(partesDaArvore(0.85).madeira).toBe(1);
    expect(partesDaArvore(0.1).sobe).toBeLessThan(0.3);
    expect(partesDaArvore(0.6).sobe).toBeGreaterThan(1);
    // No fim ela se recolhe para baixo.
    expect(partesDaArvore(0.99).sobe).toBeLessThan(0.6 * partesDaArvore(0.7).sobe);
  });
  it('nada acende nem apaga de estalo', () => {
    for (const k of ['folha', 'madeira', 'sobe'] as const) for (let i = 1; i < QUEIMA.length; i++) expect(Math.abs(partesDaArvore(QUEIMA[i])[k] - partesDaArvore(QUEIMA[i - 1])[k]), `${k} em ${QUEIMA[i]}`).toBeLessThan(0.25);
    const a = [arvoreEm(40.5, 40.5)];
    expect(corpos({ arvores: a, foi: 1 })).toHaveLength(0);
    expect(corpos({ arvores: a, foi: 0.3, calor: 0.05 })[0].baixo).toBe(0);
    expect(corpos({ arvores: a, foi: 0.3, calor: 0.2 })[0].baixo).toBeLessThan(0.4);
  });
  it('o fogo do tronco não passa muito da árvore, e sai do tamanho dela', () => {
    for (const [x, z] of LUGARES) for (const altura of [0.8, 1.15, 1.6]) for (const foi of QUEIMA.slice(0, 100)) {
      const a = arvoreEm(x, z, { altura }), [c] = corpos({ arvores: [a], foi });
      expect(c.alto).toBe(alturaDaArvore(a));
      expect(c.sobe).toBeLessThan(1.11 * c.alto + 1);
    }
  });
});

describe('a chama do arbusto', () => {
  it('passa do alto dele, mais no mais alto, e mingua sem sumir enquanto fere', () => {
    const em = (raio: number, foi = 0): CorpoEmChamas => corpos({ plantas: [arbustoEm(40.5, 40.5, raio)], foi })[0];
    for (const raio of [0.2, 0.5, 1]) expect(em(raio).sobe).toBeGreaterThan(alturaDaPlanta(arbustoEm(0, 0, raio)) + 0.6);
    expect(em(1).sobe).toBeGreaterThan(em(0.5).sobe);
    expect(em(0.5, 0.9).sobe).toBeLessThan(em(0.5).sobe);
    for (const foi of QUEIMA.slice(0, 98)) expect(em(0.3, foi).baixo, `queimado: ${foi}`).toBeGreaterThan(0.4);
    expect(corpos({ plantas: [arbustoEm(40.5, 40.5)], foi: 1 })).toHaveLength(0);
    expect(forcaDoArbusto(0)).toBe(0);
  });
  it('duas plantas na mesma célula ardem cada uma no corpo dela', () => {
    expect(corpos({ plantas: [arbustoEm(40.3, 40.3), arbustoEm(40.7, 40.7)] }).map((c) => c.x)).toEqual([40.3, 40.7]);
  });
  it('acende a base no chão em volta dele, maior no maior, até acabar; a árvore e o abrigo de pedra, nenhuma', () => {
    const sob = (arvores: ArvoreMapa[], plantas: PlantaChao[], resta = 1): number => {
      const f = fogoFalso(L, L), p = new PlantasEmChamas(), acima = new Float32Array(L * L), chao = new Float32Array(L * L).fill(9), i = 40 * L + 40;
      f.calor[i] = 1; f.acesas[i] = 7;
      for (const c of ['arbusto', 'arvore'] as const) { f.carga[c][i] = 1; f.resta[c][i] = resta; }
      p.lugar(f, arvores, plantas);
      p.brilho(f, acima, chao);
      expect(chao[0], 'limpa o de antes').toBe(0);
      return chao[i];
    };
    expect(sob([], [arbustoEm(40.5, 40.5, 1)])).toBe(1);
    expect(sob([], [arbustoEm(40.5, 40.5, 0.3)])).toBeGreaterThan(0.5);
    expect(sob([], [arbustoEm(40.5, 40.5, 0.3)])).toBeLessThan(0.8);
    expect(sob([], [arbustoEm(40.5, 40.5, 1)], 0.1)).toBeLessThan(0.4);
    expect(sob([], [arbustoEm(40.5, 40.5, 1)], 0)).toBe(0);
    expect(sob([arvoreEm(40.5, 40.5)], [])).toBe(0);
    expect(sob([], [arbustoEm(40.5, 40.5, 1, ABRIGO_DE_PEDRA)])).toBe(0);
  });
});

it('a mesma planta arde igual no mesmo lugar do mundo, qualquer que seja a janela', () => {
  const f = fogoFalso(L, L, [16, -16]), a = [arvoreEm(40.5, 40.5)];
  expect(corpos({ arvores: a, foi: 0.4, fogo: f })).toEqual(corpos({ arvores: a, foi: 0.4 }));
});
