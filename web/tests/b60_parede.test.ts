import { describe, expect, it } from 'vitest';
import { descreverBacia, gargantaDoRio } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { BACIAS_6, ladosDoRio } from './apoio/margem';

/** B60: fora da garganta, o barranco cheio não ergue a encosta inteira numa parede só. */
describe('B60: a parede do barranco', () => {
  const soma = { altos: 0, paredes: 0, garganta: 0 };
  it.each([2, 7, 11])('semente %i: as margens altas do barranco, medidas', (s) => {
    let altos = 0, paredes = 0, naGarganta = 0;
    for (const [gx, gz] of BACIAS_6) for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
      for (const { x, z, nx, nz, t } of ladosDoRio(r, 2)) {
        const garganta = gargantaDoRio(r, t);
        if (garganta > 0.02 && garganta < 0.9) continue;
        // Da beira para fora, até 5 u: a maior subida em 1 u, sem outra água no caminho.
        const h: number[] = [];
        for (let d = 0.5; d <= 6; d += 0.25) {
          const px = x + nx * d, pz = z + nz * d;
          if (h.length && aguaComBordaEm(px, pz, s).borda > 0) { h.length = 0; continue; }
          h.push(alturaProcedural(px, pz, s));
        }
        if (h.length < 12 || !(margemVivaDoRelevo(x + nx * 1.5, z + nz * 1.5, s).barranco > 0.95) || h[h.length - 1] - h[0] < 1.8) continue;
        let sobe = 0;
        for (let i = 4; i < h.length; i++) sobe = Math.max(sobe, h[i] - h[i - 4]);
        if (garganta >= 0.9) naGarganta = Math.max(naGarganta, sobe);
        else { altos++; if (sobe > 1.6) paredes++; }
      }
    }
    expect(altos).toBeGreaterThan(50);
    soma.altos += altos;
    soma.paredes += paredes;
    soma.garganta = Math.max(soma.garganta, naGarganta);
  });

  it('poucas sobem mais de 1,6 u em 1 u, e a garganta segue alta', () => {
    // Com a parede inteira eram 25% (as que sobram têm outra causa); com o teto, 16%.
    expect(soma.paredes / soma.altos).toBeLessThan(0.2);
    expect(soma.garganta).toBeGreaterThan(3);
  });
});
