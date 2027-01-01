/** O joystick contra o paredão da montanha (docs/guias/criatura.md#joystick-invisível). À parte por montar a janela, que pesa. */
import { afterAll, beforeAll, describe, it } from 'vitest';
import { formasDaMontanha } from '../src/sim/mapa/formacoes_montanha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { paraPouco } from './apoio/trilho';

describe.each([7, 42])('no pé do paredão, semente %i', (s) => {
  // A montanha se monta uma vez só, e custa segundos.
  beforeAll(() => {
    MONTANHA.ligada = true;
    formasDaMontanha(s);
  });
  afterAll(() => { MONTANHA.ligada = false; });
  // Com a direção sem ajuda, ela parava em 5 de cada 6 idas.
  it('ela para pouco e não vai e volta', () => {
    const c = primeiraMontanha(s);
    paraPouco(c.x + RAIO_MACICO / 2, c.z, s, 0.2);
  });
});
