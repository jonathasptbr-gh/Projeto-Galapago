import { it } from 'vitest';
import { aguaComBordaEm, aguaFixaEm } from '../../src/sim/mapa/relevo';
it('borda', () => {
  for (const [x, z, s] of [[152.9, -63.1, 42], [127.1, -65.7, 42], [-56, -151, 7], [-45.1, -139.9, 7]]) console.log(x, z, JSON.stringify(aguaFixaEm(x, z, s)), JSON.stringify(aguaComBordaEm(x, z, s)));
});
