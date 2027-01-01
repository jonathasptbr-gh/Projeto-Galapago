import { describe, expect, it } from 'vitest';
import { GIROS, deitando, giroCortado, malhaDoToco, malhaDoTroncoCortado, copaCortada, vestirEmPe } from '../src/sim/arvore_cortada';
import { COPA_DEITADA, type MalhaCopaDeitavel } from '../src/sim/copa_deitada';
import { medidaCortada } from '../src/sim/flora_plano';
import { floraDoJogo, lerT3 } from './apoio/flora';

// VF1e (docs/guias/arvores.md#corte-e-queda): as malhas da árvore cortada, de todas as espécies.

const ASSET = floraDoJogo(), COPAS = lerT3().meshes;
const TRONCOS = Object.keys(ASSET.meshes).filter((n) => /^Troncos_[A-Z]\w*_\d$/.test(n) && medidaCortada(ASSET, n));
type Ponto = [number, number, number];
/** A normal (×2 a área) do triângulo `t`, com a volta do jogo, que troca o 2º e o 3º vértice. */
const normal = (v: ArrayLike<number>, t: number): Ponto => {
  const p = (i: number): Ponto => [v[t * 9 + i * 3], v[t * 9 + i * 3 + 1], v[t * 9 + i * 3 + 2]], [a, c, b] = [p(0), p(1), p(2)];
  const u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
  return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
};
const area = (n: Ponto): number => Math.hypot(...n) / 2;

describe.each(TRONCOS)('%s cortado', (nome) => {
  const m = medidaCortada(ASSET, nome)!, tronco = ASSET.meshes[nome] as { v: number[]; c: string[] };

  it('o toco tem em cima uma tampa redonda e inteira, virada para o céu, e nada acima do corte', () => {
    const { v, tri } = malhaDoToco(tronco, m);
    let tampa = 0;
    for (let t = 0; t < tri; t++) {
      const ys = [1, 4, 7].map((i) => v[t * 9 + i]);
      expect(Math.max(...ys)).toBeLessThanOrEqual(m.corte + 1e-9);
      if (Math.min(...ys) < m.corte - 1e-9) continue;
      const n = normal(v, t);
      if (area(n) < 1e-9) continue;
      expect(n[1], `triângulo ${t}`).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) expect(Math.hypot(v[t * 9 + i * 3], v[t * 9 + i * 3 + 2])).toBeLessThanOrEqual(m.raio * 1.001);
      tampa += area(n);
    }
    // O disco, a menos do que os 24 lados perdem.
    expect(tampa / (Math.PI * m.raio ** 2)).toBeGreaterThan(0.94);
  });

  it('o tronco deitado fecha do lado do toco, guarda o tamanho e pousa na altura dele, em qualquer giro', () => {
    for (let k = 0; k < GIROS; k += 3) {
      const { v, tri, emPe } = malhaDoTroncoCortado(tronco, m, k);
      expect(emPe).toHaveLength(v.length);
      let tampa = 0;
      for (let t = 0; t < tri; t++) {
        // A tampa: os três vértices de pé estão no corte.
        if ([0, 3, 6].some((i) => Math.abs(emPe[t * 9 + i]) > 1e-6)) continue;
        const n = normal(v, t);
        if (area(n) < 1e-9) continue;
        expect(n[0]).toBeLessThan(0);
        tampa += area(n);
      }
      // (o anel da beira anda um pouco com a casca)
      expect(tampa / (Math.PI * (m.raio * m.k) ** 2)).toBeGreaterThan(0.85);
      // O comprimento é o que ela tinha acima do corte.
      let fim = 0, pe = 0;
      for (let i = 0; i < v.length; i += 3) { fim = Math.max(fim, v[i]); pe = Math.max(pe, emPe[i]); }
      expect(Math.abs(fim - pe)).toBeLessThan(0.35);
    }
  });

  it('a copa deitada guarda todas as folhas e quase todo o lado de cima, e só cede no de baixo, sem furar o chão', () => {
    const copa = COPAS[nome.replace('Troncos_', 'Folhas_')] as unknown as MalhaCopaDeitavel;
    const { v, emPe } = copaCortada(copa, m, 2);
    expect(v).toHaveLength(copa.v.length);
    let alto = -Infinity, altoEmPe = -Infinity, fundo = Infinity;
    for (let i = 1; i < v.length; i += 3) { alto = Math.max(alto, v[i]); altoEmPe = Math.max(altoEmPe, emPe[i]); fundo = Math.min(fundo, v[i]); }
    expect(alto / altoEmPe).toBeGreaterThan(0.8);
    expect(fundo).toBeGreaterThan(COPA_DEITADA.base - 0.35);
  });
});

it('há árvore de cada espécie para cortar', () => expect(TRONCOS.length).toBeGreaterThan(8));

it('sem largura, giro nem curva a mais, os vértices de pé são os da malha; a forma deitada só chega perto do chão', () => {
  const m = medidaCortada(ASSET, TRONCOS[0])!, { emPe } = malhaDoTroncoCortado(ASSET.meshes[TRONCOS[0]] as { v: number[]; c: string[] }, m, 1);
  const igual = vestirEmPe(emPe, m, { largura: 1, altura: 1, sobra: 0, curva: null, giro: 1 });
  for (let i = 0; i < emPe.length; i += 1) expect(igual[i]).toBeCloseTo(emPe[i], 4);
  expect([0, 0.45, 1].map(deitando)).toEqual([0, 0, 1]);
});

it('o giro da malha e o que sobra dele dão o giro da árvore', () => {
  for (const [emPe, deitada] of [[0, 0], [5.1, -2.9], [0.3, 3.1], [6.2, 0.1], [1, 1.3]]) {
    const { k, sobra } = giroCortado(emPe, deitada), d = emPe - deitada - k * ((2 * Math.PI) / GIROS) - sobra;
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThan(GIROS);
    expect(Math.abs(sobra)).toBeLessThanOrEqual(Math.PI / GIROS + 1e-9);
    expect(Math.abs(Math.sin(d / 2))).toBeLessThan(1e-9);
  }
});
