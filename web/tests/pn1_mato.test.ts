import { afterEach, describe, expect, it } from 'vitest';
import { dentroDoBloco } from '../src/sim/mapa/blocos_pedra';
import { matoDoBloco } from '../src/sim/mapa/mato_da_pedra';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { blocosPerto, chaoDoMiolo } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../src/sim/mapa/relevo';


afterEach(() => { MONTANHA.ligada = false; });

const SEMENTES = [42, 7, 20261130];
interface Medida { blocos: number; pior: number; fora: number; altos: number[] }
const medidas = new Map<number, Medida>();

/** O capim de quatro pedaços da montanha: a pior distância (u) de um tufo a uma junta e a maior dele ao próprio bloco. */
function medir(s: number): Medida {
  let r = medidas.get(s);
  if (!r) {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), altos: number[] = [];
    let blocos = 0, pior = 0, fora = 0;
    for (const [dx, dz] of [[90, 0], [-70, 90], [20, -120], [-130, -60]]) {
      const todos = blocosPerto(m.x + dx, m.z + dz, 14, s, LONGE_DO_RELEVO);
      for (const c of todos) {
        if (Math.hypot(c.x - m.x - dx, c.z - m.z - dz) > 8) continue;
        blocos++;
        for (const t of matoDoBloco(c, todos.filter((v) => v !== c), s, LONGE_DO_RELEVO)) {
          // A distância (u) dele à superfície do vizinho mais perto, ou à terra.
          const terra = Math.abs(t.y - chaoDoMiolo(t.x, t.z, s, LONGE_DO_RELEVO));
          const vizinho = Math.min(...todos.filter((v) => v !== c).map((v) => Math.abs(dentroDoBloco(v.planos, [t.x, t.y, t.z]))));
          fora = Math.max(fora, Math.abs(dentroDoBloco(c.planos, [t.x, t.y, t.z])));
          pior = Math.max(pior, Math.min(terra, vizinho));
          altos.push(t.alto);
          expect(LONGE_DO_RELEVO.nivel(t.x, t.z, s) ?? -Infinity).toBeLessThan(t.y);
        }
      }
    }

    medidas.set(s, r = { blocos, pior, fora, altos });
  }
  return r;
}

/** PN1: o capim da rocha só nasce onde dois blocos, ou o bloco e a terra, se encontram. */
describe('PN1: o capim nas juntas da rocha', () => {
  it.each(SEMENTES)('semente %i: cada tufo está numa junta, e há de vários tamanhos', (s) => {
    const { pior, fora, altos } = medir(s);

    expect(fora).toBeLessThan(0.05);
    expect(pior).toBeLessThan(0.18);
    expect(Math.max(...altos)).toBeGreaterThan(2 * Math.min(...altos));
  });

  // Por semente, a conta varia demais (0,14 a 0,40 tufo por bloco em 14 sementes); juntas, a amostra passa de mil blocos.
  it('nas três sementes juntas, um tufo a cada quatro blocos', () => {
    const r = SEMENTES.map(medir), tufos = r.reduce((n, m) => n + m.altos.length, 0), blocos = r.reduce((n, m) => n + m.blocos, 0);

    expect(blocos).toBeGreaterThan(1000);
    expect(tufos).toBeGreaterThan(0.24 * blocos);
  });
});
