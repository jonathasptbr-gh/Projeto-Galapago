import { describe, expect, it } from 'vitest';
import { arvores, clareira } from '../src/sim/natureza';

describe('mata fixa NATUREZA', () => {
  it('é determinística com a mesma semente', () => {
    expect(arvores(42)).toEqual(arvores(42));
  });

  it('a clareira fica no lugar e sem árvore', () => {
    expect(clareira(-12, 6)).toBe(true);
    expect(arvores().some((a) => clareira(a.x, a.z))).toBe(false);
  });
});
