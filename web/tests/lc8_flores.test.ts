/**
 * LC8: a flor segue o lugar (`cenario_vivo`, `lugar` em `dados/cenario_vivo.json`): na
 * sombra da mata só flor de sombra, e nenhuma na rocha nua da montanha.
 */
import { describe, expect, it } from 'vitest';
import { CenarioVivo, DEFS_CENA, florNoLugar, type MundoCena } from '../src/sim/cenario_vivo';

describe('LC8: as flores', () => {
  const L = DEFS_CENA.lugar, cor = (n: string) => DEFS_CENA.flores[n];
  const mundo = (o: Partial<MundoCena>): MundoCena => ({ prof: () => 0, bioma: () => 'floresta', junco: () => null, tronco: () => null, ...o });
  const plantas = (semente: number, m: MundoCena, estacao: number) => {
    const c = new CenarioVivo(semente);
    c.refazer(0, 0, m, { posicao: estacao, noite: false });
    return c.plantas;
  };

  it('na sombra da mata, só flor de sombra, em toda estação; no campo, a de sempre', () => {
    for (const n of Object.keys(DEFS_CENA.flores)) {
      expect(L.na_sombra).toContain(florNoLugar(n, 1, 0.4));
      expect(florNoLugar(n, 0, 0.4)).toBe(n);
    }
    const deSombra = new Set(L.na_sombra.map(cor));
    for (const s of [3, 7, 42, 99]) for (const est of [0, 1, 2, 3]) {
      for (const p of plantas(s, mundo({}), est)) if (p.flor) expect(deSombra.has(p.cor)).toBe(true);
    }
  });

  it('na rocha nua da montanha não há flor, e a almofada que entra mantém a quantidade', () => {
    for (const s of [3, 7, 42, 99]) for (const est of [0, 1, 2]) {
      for (const p of plantas(s, mundo({ gramado: () => 0 }), est)) expect(p.flor).toBe(false);
      const serra = { bioma: () => 'montanha' };
      const antes = plantas(s, mundo(serra), est), nua = plantas(s, mundo({ ...serra, gramado: (x) => (x < 0 ? 0 : 1) }), est);
      expect(nua.map((p) => [p.x, p.z])).toEqual(antes.map((p) => [p.x, p.z]));
      expect(antes.some((p) => p.flor && p.x < 0)).toBe(true);
      expect(nua.filter((p) => p.x < 0).every((p) => !p.flor && L.na_rocha.includes(p.cor))).toBe(true);
      expect(nua.filter((p) => p.x >= 0)).toEqual(antes.filter((p) => p.x >= 0));
    }
  });
});
