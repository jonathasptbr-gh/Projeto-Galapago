/**
 * RV-B B16: nadando (água acima de `PROF_NADO`), o lobo não marca pegada no
 * leito. Antes, `main.ts` decidia `noChao` só pelo pulo.
 */
import { describe, expect, it } from 'vitest';
import { PROF_NADO, VAU_RASO } from '../src/sim/agua';
import { patasNoChao } from '../src/sim/pegadas';

describe('B16: pegada no nado', () => {
  it('em seco e no vau a pata marca; nadando, não', () => {
    expect(patasNoChao(false, 0)).toBe(true);
    expect(patasNoChao(false, VAU_RASO)).toBe(true);
    expect(patasNoChao(false, PROF_NADO * 0.9)).toBe(true);
    expect(patasNoChao(false, PROF_NADO)).toBe(false);
    expect(patasNoChao(false, 1.2)).toBe(false);
  });

  it('o pulo continua sem marcar', () => {
    expect(patasNoChao(true, 0)).toBe(false);
  });
});
