import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { friezaDaArea, linhaDaNeve, nevePereneDaArea } from '../src/sim/mapa/neve_montanha';
import { LONGE_DO_RELEVO, distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';

beforeAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = true; });
afterAll(() => { MONTANHA.ligada = PAREDOES_NOVOS.ligada = false; });

describe('MONTANHA DE PEDRA: a neve', () => {
  it.each([42, 7])('semente %i: no inverno, no alto, ela cobre o caminho até o pé da parede', (s) => {
    const m = primeiraMontanha(s), lado = 64, x0 = Math.round(m.x) - lado, z0 = Math.round(m.z) - lado, res = 2;
    const f = friezaDaArea(x0, z0, 2 * lado, 2 * lado, res, s, (x, z) => alturaJogoEm(x, z, s), () => [])!, neve = new Float32Array(f.length / 2);
    nevePereneDaArea(f, linhaDaNeve(3), neve);
    let pe = 0, nua = 0;
    for (let j = 0; j < 2 * lado * res; j += 2) for (let i = 0; i < 2 * lado * res; i += 2) {
      const x = x0 + (i + 0.5) / res, z = z0 + (j + 0.5) / res, c = caminhoEm(x, z, s, LONGE_DO_RELEVO);
      if (c.beira > -0.3 || c.beira < -1.5 || c.h < 80 || pedraEm(x, z, s, LONGE_DO_RELEVO).bloco || distanciaDaAguaDoRelevo(x, z, 4, s) < 4) continue;
      pe++;
      if (neve[j * 2 * lado * res + i] < 0.3) nua++;
    }
    if (process.env.VER) console.log('T neve', s, pe, (nua / pe).toFixed(3));
    expect(pe).toBeGreaterThan(100);
    expect(nua / pe).toBeLessThan(0.05);
  });
});
