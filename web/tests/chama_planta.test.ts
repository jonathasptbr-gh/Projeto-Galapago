import { describe, expect, it } from 'vitest';
import { CAMPOS, ChaoDaChama } from '../src/sim/chama';
import { VEU, alturaDaArvore } from '../src/sim/chama_altura';
import { DA_PLANTA, FEITIO, PlantasEmChamas, partesDaArvore } from '../src/sim/chama_planta';
import { ABRIGO_DE_PEDRA, type PlantaChao } from '../src/sim/mapa/mancha_contato';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { type FogoFalso, fogoFalso } from './apoio/chama_palco';

const L = 80, LUGARES = [[40.5, 40.5], [12.3, 61.8], [66.1, 20.4], [33.7, 8.2], [5.5, 5.5]] as const;
interface Lingua { x: number; y: number; z: number; calor: number; feitio: number; alto: number }
const arvoreEm = (x: number, z: number, mais: Partial<ArvoreMapa> = {}): ArvoreMapa => ({ x, z, especie: 'mata', altura: 1.15, raio: 1.4, ...mais }) as ArvoreMapa;
const arbustoEm = (x: number, z: number, raio = 0.8, especie = 'azevinho'): PlantaChao => ({ x, z, raio, especie }) as PlantaChao;
/** As línguas da planta que já queimou `foi` (0..1), com o calor cheio ou o dado. */
function linguas({ arvores = [] as ArvoreMapa[], plantas = [] as PlantaChao[], foi = 0, calor = 1, cabem = 400, fogo = undefined as FogoFalso | undefined, chao = (_x: number, _z: number): number => 0 } = {}): Lingua[] {
  const f = fogo ?? fogoFalso(L, L), p = new PlantasEmChamas(), para = new Float32Array(cabem * CAMPOS);
  for (const [lista, camada] of [[arvores, 'arvore'], [plantas, 'arbusto']] as const) for (const { x, z } of lista) {
    const i = (Math.floor(z) - f.origem[1]) * L + Math.floor(x) - f.origem[0];
    f.calor[i] = calor; f.acesas[i] = 7; f.carga[camada][i] = 1; f.resta[camada][i] = 1 - foi;
  }
  p.lugar(f, arvores, plantas);
  const n = p.listar(f, new ChaoDaChama(L, L, f.origem, chao), [0, 0, 0], () => true, para, 0);
  return Array.from({ length: n }, (_, k) => { const a = para.subarray(k * CAMPOS); expect(a[6]).toBe(DA_PLANTA); return { x: a[0], y: a[1], z: a[2], calor: a[4], feitio: a[5], alto: a[7] }; });
}
const de = (l: Lingua[], feitio: number): Lingua[] => l.filter((v) => v.feitio === feitio);

it('na encosta a chama nasce no pé da planta, e não no canto da célula', () => {
  const chao = (x: number, z: number): number => 0.8 * x - 0.5 * z;
  for (const [x, z] of [[40.9, 40.1], [12.1, 61.9], [66.5, 20.5]]) for (const planta of [{ plantas: [arbustoEm(x, z)] }, { arvores: [arvoreEm(x, z)], foi: 0.3 }]) {
    const plano = linguas(planta), torto = linguas({ ...planta, chao });
    expect(torto.length).toBeGreaterThan(3);
    torto.forEach((l, k) => expect(l.y - plano[k].y).toBeCloseTo(chao(x, z), 2));
  }
});

describe('a chama da árvore', () => {
  it('sobe o tronco, toma a copa e acaba nos galhos', () => {
    const [x, z] = LUGARES[0], em = (foi: number): number => de(linguas({ arvores: [arvoreEm(x, z)], foi }), FEITIO.copa).length;
    expect(em(0.01)).toBe(0);
    expect(em(0.3)).toBeGreaterThan(12);
    expect(em(0.85)).toBeLessThan(0.6 * em(0.3));
    expect(em(0.85)).toBeGreaterThan(0);
    expect(partesDaArvore(0.3).copa).toBe(1);
  });
  it.each([0.1, 0.4, 0.7, 0.84, 0.93])('no tronco as línguas são uma chama só, sem vão entre elas (queimado: %f)', (foi) => {
    for (const [x, z] of LUGARES) for (const altura of [0.8, 1.15, 1.6]) {
      const t = de(linguas({ arvores: [arvoreEm(x, z, { altura })], foi }), FEITIO.tronco).sort((a, b) => a.y - b.y);
      expect(t.length).toBeGreaterThan(3);
      expect(t[0].y, 'nasce do pé').toBeLessThan(0.01);
      for (let k = 1; k < t.length; k++) expect(t[k].y - t[k - 1].y, `${x},${z} altura ${altura}, a ${k}ª`).toBeLessThan(Math.max(...t.slice(0, k).map((v) => v.y + v.alto)) - t[k - 1].y);
    }
  });
  it('no fim ela se recolhe: o tronco arde mais baixo, e as da copa se fecham em volta dele em vez de boiar longe', () => {
    for (const [x, z] of LUGARES) {
      const a = [arvoreEm(x, z)], cheia = linguas({ arvores: a, foi: 0.3 }), fim = linguas({ arvores: a, foi: 0.85 }), longe = (l: Lingua[]): number => Math.max(...de(l, FEITIO.copa).map((v) => Math.hypot(v.x - x, v.z - z))), topo = (l: Lingua[]): number => Math.max(...de(l, FEITIO.tronco).map((v) => v.y));
      expect(longe(fim)).toBeLessThan(0.5 * longe(cheia));
      expect(topo(fim)).toBeLessThan(0.4 * topo(cheia));
    }
  });
  it('nada acende nem apaga de estalo: no começo e no fim a língua nasce e morre pequena', () => {
    const a = [arvoreEm(40.5, 40.5)], maior = (foi: number, calor = 1): number => Math.max(0, ...linguas({ arvores: a, foi, calor }).map((v) => v.alto * v.calor));
    expect(maior(0.995)).toBeLessThan(0.12 * maior(0.3));
    expect(maior(1)).toBe(0);
    expect(maior(0.3, 0.05)).toBe(0);
    expect(maior(0.3, 0.2)).toBeLessThan(0.4 * maior(0.3));
  });
  it('fica no corpo dela: nenhuma língua nasce fora da copa nem acima da árvore', () => {
    for (const foi of [0.1, 0.3, 0.6, 0.9]) for (const [x, z] of LUGARES) {
      const a = arvoreEm(x, z);
      for (const v of linguas({ arvores: [a], foi })) {
        expect(Math.hypot(v.x - x, v.z - z)).toBeLessThan(2.75);
        expect(v.y).toBeLessThan(0.9 * alturaDaArvore(a));
      }
    }
  });
});

describe('a chama do arbusto', () => {
  it('duas plantas na mesma célula não ardem iguais', () => {
    const l = linguas({ plantas: [arbustoEm(40.3, 40.3), arbustoEm(40.7, 40.7)] }), n = l.length / 2;
    expect(n).toBeGreaterThan(3);
    expect(l.slice(0, n).some((v, k) => Math.abs(v.alto - l[n + k].alto) > 0.02)).toBe(true);
  });
  it('arde no corpo dele, e mingua junta: as línguas que enfraquecem vão para o meio', () => {
    const p = [arbustoEm(40.5, 40.5)], cheia = linguas({ plantas: p }), fim = linguas({ plantas: p, foi: 0.92 }), longe = (l: Lingua[]): number => Math.max(...l.map((v) => Math.hypot(v.x - 40.5, v.z - 40.5)));
    expect(cheia.length).toBeGreaterThan(5);
    expect(longe(cheia)).toBeLessThan(0.8);
    expect(longe(fim)).toBeLessThan(0.7 * longe(cheia));
    expect(linguas({ plantas: p, foi: 1 })).toHaveLength(0);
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

it('a mesma planta arde igual no mesmo lugar do mundo, qualquer que seja a janela, e a lista para no que cabe', () => {
  const f = fogoFalso(L, L, [16, -16]), a = [arvoreEm(40.5, 40.5)];
  expect(linguas({ arvores: a, foi: 0.4, fogo: f })).toEqual(linguas({ arvores: a, foi: 0.4 }));
  expect(linguas({ arvores: a, foi: 0.4, cabem: 7 })).toHaveLength(7);
});

it('o véu mostra a língua inteira, e a fumaça por cima dela', () => {
  expect(VEU.chama).toBeGreaterThan(VEU.lingua);
  expect(VEU.fumaca).toBeGreaterThan(VEU.chama);
  expect(VEU.fumaca).toBeLessThanOrEqual(1);
});
