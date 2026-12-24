import { afterEach, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { lagoasDaVarzea, lagoasDoBanhado } from '../src/sim/mapa/hidrografia';
import { MONTANHA, RAIO_MACICO, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, baciasDoRelevo, baseJogo } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';

afterEach(() => { MONTANHA.ligada = false; PAREDOES_NOVOS.ligada = false; });

/** O começo (u) do rio que não se mede. */
const NASCENTE = 7;

/** PN1: com MONTANHA DE PEDRA nada atravessa a água, e não há água solta ao lado do rio ou do lago que pareça rio cortado. */
describe('PN1: os rios da montanha de pedra', () => {
  it.each([20261130, 42, 12, 99, 1234].flatMap((s) => [[s, 0], [s, 1]]))('semente %i, metade %i: todo rio corre sem corte, e nenhuma lagoa fica entre as rochas', (s, metade) => {
    MONTANHA.ligada = true;
    PAREDOES_NOVOS.ligada = true;
    const m = primeiraMontanha(s), R = RAIO_MACICO, cortes: string[] = [];
    let pontos = 0, qual = 0;
    for (const b of baciasDoRelevo(m.x - R, m.z - R, m.x + R, m.z + R, s)) {
      for (const l of [...lagoasDoBanhado(b, s, baseJogo), ...b.rios.flatMap((r) => lagoasDaVarzea(r, s, baseJogo))]) {
        // O ápice do arco.
        expect(somaDaMontanha(l.cx + l.raio * Math.cos(l.rumo), l.cz + l.raio * Math.sin(l.rumo), s)).toBeLessThan(0.6);
      }
      // O olho d'água, de poucos cm de fundo, fica de fora.
      for (const { fino } of b.rios) if (qual++ % 2 === metade) for (let i = 1, anda = -NASCENTE; i < fino.length / 2 - 1; i++) {
        anda += Math.hypot(fino[i * 2] - fino[i * 2 - 2], fino[i * 2 + 1] - fino[i * 2 - 1]);
        const x = fino[i * 2], z = fino[i * 2 + 1];
        if (anda < 1 || somaDaMontanha(x, z, s) < 12) continue;
        anda = 0;
        pontos++;
        const tx = fino[i * 2 + 2] - fino[i * 2 - 2], tz = fino[i * 2 + 3] - fino[i * 2 - 1], l = Math.hypot(tx, tz) || 1;
        // De lado a lado, a água tem por onde passar.
        const passa = [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2].some((d) => {
          const a = x - (tz / l) * d, c = z + (tx / l) * d, agua = aguaFixaEm(a, c, s);
          return agua !== null && alturaJogoEm(a, c, s) < agua.nivel - 0.02;
        });
        if (!passa) cortes.push(`${x.toFixed(0)},${z.toFixed(0)}`);
      }
    }
    expect(pontos).toBeGreaterThan(80);
    expect(cortes).toEqual([]);
  });
});
