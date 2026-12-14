/**
 * RV-B B16: nadando (água acima de `PROF_NADO`), o lobo não marca pegada no
 * leito. Antes, `main.ts` decidia `noChao` só pela camada e pelo pulo.
 */
import { describe, expect, it } from 'vitest';
import { PROF_NADO, VAU_RASO } from '../src/sim/agua';
import { patasNoChao } from '../src/sim/pegadas';

describe('B16: pegada no nado', () => {
  it('em seco e no vau a pata marca; nadando, não', () => {
    expect(patasNoChao(true, false, 0)).toBe(true);
    expect(patasNoChao(true, false, VAU_RASO)).toBe(true);
    expect(patasNoChao(true, false, PROF_NADO * 0.9)).toBe(true);
    expect(patasNoChao(true, false, PROF_NADO)).toBe(false);
    expect(patasNoChao(true, false, 1.2)).toBe(false);
  });

  it('o pulo e o subsolo continuam sem marcar', () => {
    expect(patasNoChao(true, true, 0)).toBe(false);
    expect(patasNoChao(false, false, 0)).toBe(false);
  });
});
