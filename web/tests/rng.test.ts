import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';

/** O sorteio de referência: o estado sempre em 32 bits. */
function referencia(semente: number): () => number {
  let s = ((semente >>> 0) || 0x9e3779b9) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Rng', () => {
  it('a sequência é a de 32 bits, também depois de milhões de sorteios', () => {
    for (const semente of [1, 0x5eed1234, 0xffffffff]) {
      const r = new Rng(semente), ref = referencia(semente);
      let diferentes = 0;
      // Sem o corte em 32 bits, o estado passa de 2^53 em ~4,9 milhões de sorteios.
      for (let n = 0; n < 5_500_000; n++) if (r.next() !== ref()) diferentes++;
      expect(diferentes).toBe(0);
    }
  });
});
