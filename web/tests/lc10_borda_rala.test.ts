/** LC10: a borda rala da grama na clareira (`estiloRala`), em vários pontos do mundo. */
import { expect, it } from 'vitest';
import estilo from '../../dados/estilo.json';
import { estiloRala, estiloTerra } from '../src/sim/grama_estilo';

const P = { manchaEscala: estilo.chao.mancha_escala, terraEscala: estilo.chao.terra_escala, terraLimiar: estilo.chao.terra_limiar };

it('LC10: a grama entra rala na clareira, nunca falta onde havia, e o miolo ainda é terra', () => {
  let borda = 0, aMais = 0, miolo = 0;
  for (const [ox, oz] of [[0, 0], [-900, 400], [5000, -3000], [321, 77]]) for (let i = 0; i < 160; i++) for (let j = 0; j < 160; j++) {
    const x = ox + i * 0.61, z = oz + j * 0.61, t = estiloTerra(x, z, P), r = estiloRala(x, z, P);
    expect(r).toBeLessThanOrEqual(t);
    if (t > 0.02 && t < 0.98) borda++;
    if (t - r > 0.05) aMais++;
    if (r > 0.95) miolo++;
  }
  expect(aMais).toBeGreaterThan(borda * 0.3);
  expect(miolo).toBeGreaterThan(200);
});
