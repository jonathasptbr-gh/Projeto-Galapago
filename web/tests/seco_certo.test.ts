/** `secoCerto` poupa a conta do vale a quem só pergunta se há água: nunca pode dizer seco onde há. */
import { describe, expect, it } from 'vitest';
import { secoCerto } from '../src/sim/mapa/hidrografia';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaFixaEm, baseJogo } from '../src/sim/mapa/relevo';

describe('secoCerto', () => {
  for (const semente of [42, 7, 1234, 99]) it(`semente ${semente}: seco certo nunca tem água, na montanha e na planície`, () => {
    const m = primeiraMontanha(semente), erros: string[] = [];
    let secos = 0, aguas = 0, total = 0;
    for (const [cx, cz, meia, passo] of [[m.x, m.z, 500, 7.3], [0, 0, 300, 5.9]]) {
      for (let z = cz - meia; z <= cz + meia; z += passo) for (let x = cx - meia; x <= cx + meia; x += passo) {
        const seco = secoCerto(x, z, semente, baseJogo), agua = aguaFixaEm(x, z, semente) !== null;
        total++;
        if (seco) secos++;
        if (agua) aguas++;
        if (seco && agua) erros.push(`${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(erros).toEqual([]);
    // O atalho vale a pena (a maior parte do chão é seca) e a amostra pega água.
    expect(secos / total).toBeGreaterThan(0.5);
    expect(aguas).toBeGreaterThan(300);
  });
});
