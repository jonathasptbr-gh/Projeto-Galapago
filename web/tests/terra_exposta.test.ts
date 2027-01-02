/**
 * LC10 e LC5b: a terra exposta da clareira e da trilha, o ladrilho dela (`sim/chao_restos`).
 */
import { describe, expect, it } from 'vitest';
import { LADO_RESTOS, TOM_TERRA, ladrilhoDosRestos } from '../src/sim/chao_restos';

const d = ladrilhoDosRestos(), n = LADO_RESTOS, canal = (c: number, x: number, y: number) => d[(((y + n) % n) * n + ((x + n) % n)) * 2 + c];

describe('o ladrilho dos restos', () => {
  it('a mesma pintura sempre, só com terra e raiz: a pedra, o graveto e a folha são peças de verdade', () => {
    expect(ladrilhoDosRestos()).toEqual(d);
    expect(d.length).toBe(n * n * 2);
    let raiz = 0, luz = 0;
    for (let k = 0; k < n * n; k++) { luz += d[k * 2]; if (d[k * 2 + 1] > 128) raiz++; }
    expect(raiz / (n * n)).toBeGreaterThan(0.005);
    expect(raiz / (n * n)).toBeLessThan(0.12);
    // O brilho médio é o da terra: a clareira não clareia nem escurece no conjunto.
    expect(Math.abs(luz / (n * n) / 255 - TOM_TERRA)).toBeLessThan(0.12);
  });

  it('repete sem emenda, e não tem listra: nenhuma linha nem coluna destoa da média', () => {
    const passo = (c: (i: number) => number) => { let s = 0; for (let i = 0; i < n; i++) s += c(i); return s / n; };
    const naEmenda = passo((y) => Math.abs(canal(0, n - 1, y) - canal(0, 0, y))) + passo((x) => Math.abs(canal(0, x, n - 1) - canal(0, x, 0)));
    const dentro = passo((y) => Math.abs(canal(0, 200, y) - canal(0, 201, y))) + passo((x) => Math.abs(canal(0, x, 200) - canal(0, x, 201)));
    expect(naEmenda).toBeLessThan(dentro * 1.6);
    const geral = passo((y) => passo((x) => canal(0, x, y)));
    for (let i = 0; i < n; i++) {
      expect(Math.abs(passo((x) => canal(0, x, i)) - geral)).toBeLessThan(30);
      expect(Math.abs(passo((y) => canal(0, i, y)) - geral)).toBeLessThan(30);
    }
  });
});
