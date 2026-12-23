/**
 * LC10: a terra exposta da clareira, o ladrilho dos restos (`sim/chao_restos`).
 */
import { describe, expect, it } from 'vitest';
import { LADO_RESTOS, TOM_TERRA, ladrilhoDosRestos } from '../src/sim/chao_restos';

const d = ladrilhoDosRestos(), n = LADO_RESTOS, canal = (c: number, x: number, y: number) => d[(((y + n) % n) * n + ((x + n) % n)) * 4 + c];

describe('LC10: o ladrilho dos restos', () => {
  it('a mesma pintura sempre, com pedra, madeira e folha, e a terra ainda é a maior parte', () => {
    expect(ladrilhoDosRestos()).toEqual(d);
    let pedra = 0, madeira = 0, sempre = 0, outono = 0, luz = 0;
    for (let k = 0; k < n * n; k++) {
      const [r, g, b, a] = d.subarray(k * 4, k * 4 + 4);
      luz += r;
      if (g > 128) { if (a > 128) madeira++; else pedra++; }
      if (b > 190) sempre++;
      if (b > 90) outono++;
    }
    const f = (v: number) => v / (n * n);
    expect(f(pedra)).toBeGreaterThan(0.01);
    expect(f(madeira)).toBeGreaterThan(0.01);
    expect(f(outono)).toBeGreaterThan(2 * f(sempre));
    expect(f(sempre)).toBeGreaterThan(0.005);
    expect(f(pedra + madeira + outono)).toBeLessThan(0.35);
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
