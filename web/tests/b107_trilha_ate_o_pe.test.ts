import { expect, it } from 'vitest';
import { MONTANHA, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';

/**
 * B107: as três trilhas chegam ao pé. A busca lê o chão junto da água; ao
 * amansar o leito, a semente 7 ficou com uma que andava 700 passos na encosta.
 */
it.each([7, 107, 42, 2, 262301052])('semente %i: toda trilha da montanha chega ao pé', (s) => {
  MONTANHA.ligada = true;
  try {
    const trilhas = caminhosDaMontanha(s, LONGE_DO_RELEVO);
    expect(trilhas).toHaveLength(3);
    for (const { x, z } of trilhas) expect(somaDaMontanha(x[x.length - 1], z[z.length - 1], s), `${x.length} passos`).toBeLessThan(7);
  } finally { MONTANHA.ligada = false; }
});
