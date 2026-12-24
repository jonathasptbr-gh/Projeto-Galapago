import { afterEach, describe, expect, it } from 'vitest';
import { dentroDoBloco } from '../src/sim/mapa/blocos_pedra';
import { matoDoBloco } from '../src/sim/mapa/mato_da_pedra';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { blocosPerto, chaoDoMiolo } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';

afterEach(() => { MONTANHA.ligada = false; PAREDOES_NOVOS.ligada = false; });

/** PN1: o capim da rocha só nasce onde dois blocos, ou o bloco e a terra, se encontram. */
describe('PN1: o capim nas juntas da rocha', () => {
  it.each([42, 7, 20261130])('semente %i: cada tufo está numa junta, e há de vários tamanhos', (s) => {
    MONTANHA.ligada = true;
    PAREDOES_NOVOS.ligada = true;
    const m = primeiraMontanha(s), altos: number[] = [];
    let blocos = 0, pior = 0;
    for (const [dx, dz] of [[90, 0], [-70, 90], [20, -120], [-130, -60]]) {
      const todos = blocosPerto(m.x + dx, m.z + dz, 14, s, LONGE_DO_RELEVO);
      for (const c of todos) {
        if (Math.hypot(c.x - m.x - dx, c.z - m.z - dz) > 8) continue;
        blocos++;
        for (const t of matoDoBloco(c, todos.filter((v) => v !== c), s, LONGE_DO_RELEVO)) {
          // A distância (u) dele à superfície do vizinho mais perto, ou à terra.
          const terra = Math.abs(t.y - chaoDoMiolo(t.x, t.z, s, LONGE_DO_RELEVO));
          const vizinho = Math.min(...todos.filter((v) => v !== c).map((v) => Math.abs(dentroDoBloco(v.planos, [t.x, t.y, t.z]))));
          expect(Math.abs(dentroDoBloco(c.planos, [t.x, t.y, t.z]))).toBeLessThan(0.05);
          pior = Math.max(pior, Math.min(terra, vizinho));
          altos.push(t.alto);
          expect(LONGE_DO_RELEVO.nivel(t.x, t.z, s) ?? -Infinity).toBeLessThan(t.y);
        }
      }
    }

    expect(pior).toBeLessThan(0.18);
    expect(altos.length).toBeGreaterThan(0.2 * blocos);
    expect(Math.max(...altos)).toBeGreaterThan(2 * Math.min(...altos));
  });
});
