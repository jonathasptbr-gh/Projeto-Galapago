import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baciasDescritasNaArea, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { baseJogo } from '../src/sim/mapa/relevo';
import { laminaDaBaixada } from './apoio/lamina';

/** B60 com a MONTANHA ligada: a mesma regra de `b60_baixada`, nas bacias em volta dela. */
describe('B60 — baixada encaixada em volta da montanha', () => {
  // Uma vez só: os terços de uma semente leem as mesmas bacias.
  beforeAll(() => {
    esquecerBacias();
    MONTANHA.ligada = true;
  });
  afterAll(() => {
    MONTANHA.ligada = false;
    esquecerBacias();
  });

  it.each([22, 42, 12].flatMap((s) => [[s, 0], [s, 1], [s, 2]]))('semente %i: com a MONTANHA ligada, as lagoas das bacias em volta dela também acabam na soleira (terço %i)', (s, terco) => {
    const m = primeiraMontanha(s), R = RAIO_MACICO;
    const lagoas = baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)
      .flatMap((b) => b.rios.flatMap((r) => r.passagens)).filter((pa) => pa.lagoa || pa.lagoas.length).filter((_, i) => i % 3 === terco);
    expect(lagoas.length).toBeGreaterThan(0);
    for (const pa of lagoas) {
      const l = laminaDaBaixada(pa, s);
      expect(l.alto, `${l.x},${l.z}`).toBeLessThan(0.6);
    }
  }, 60_000);
});
