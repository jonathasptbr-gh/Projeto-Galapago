/** MA4: onde as trilhas da montanha se cruzam, e a rocha onde se chega à travessia. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { blocosPerto, caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';
import { travessiasDaMontanha } from '../src/sim/mapa/travessias_montanha';

beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = false; });

// Em 5, 29, 31, 41, 44, 49, 50 e 99 uma trilha cortava a outra (a 31, a si mesma) com um degrau de até 5 u.
describe.each([5, 29, 31, 41, 44, 49, 50, 99, 42, 7])('semente %i', (s) => {
  it('duas trilhas que se cruzam têm ali a mesma altura, sem rampa mais íngreme por isso', () => {
    const trilhas = caminhosDaMontanha(s, LONGE_DO_RELEVO);
    let degrau = 0, rampa = 0;
    trilhas.forEach((p, q) => trilhas.slice(q).forEach((o, r) => p.x.forEach((x, i) => {
      if (i) rampa = Math.max(rampa, Math.abs(p.h[i] - p.h[i - 1]) / Math.hypot(x - p.x[i - 1], p.z[i] - p.z[i - 1]));
      for (let k = r ? 0 : i + 16; k < o.x.length; k++) if (Math.hypot(x - o.x[k], p.z[i] - o.z[k]) < 1.5) degrau = Math.max(degrau, Math.abs(p.h[i] - o.h[k]));
    })));
    expect(degrau).toBeLessThan(1.2);
    expect(rampa).toBeLessThan(0.42);
  });
});

describe.each([6, 8, 42, 11])('semente %i', (s) => {
  it('não há bloco, nem encostado noutro, no chão por onde se chega à travessia', () => {
    const lista = travessiasDaMontanha(s);
    expect(lista.length).toBeGreaterThan(0);
    for (const { margens: [a, b] } of lista) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      for (const [x, z, de] of [[a[0], a[1], -1], [b[0], b[1], 1]]) for (let d = 0; d <= 4; d += 0.5) {
        const px = x + de * d * ux, pz = z + de * d * uz;
        expect(blocosPerto(px, pz, 1, s, LONGE_DO_RELEVO).filter((c) => Math.hypot(c.x - px, c.z - pz) < 0.9), `${px}, ${pz}`).toHaveLength(0);
      }
    }
  });
});
