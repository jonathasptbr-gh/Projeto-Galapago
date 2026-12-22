import { describe, expect, it } from 'vitest';
import { CenarioVivo, DEFS_CENA, lugarDaCena, type MundoCena, type Ser } from '../src/sim/cenario_vivo';

/** R25 — as borboletas andam em grupos, sobre as flores, e a quantidade delas não cai: ela se junta. */
const mundo: MundoCena = {
  prof: (x: number, z: number) => (Math.abs(z - 20 * Math.sin(x / 30)) < 2 ? 0.3 : 0),
  bioma: (x: number) => (Math.floor(x / 60) % 2 ? 'floresta' : 'planicie'), junco: () => null, tronco: () => null,
} as unknown as MundoCena;
const dia = { posicao: 0, noite: false };
const montar = (semente: number, x: number, z: number, defs = DEFS_CENA): CenarioVivo => {
  const c = new CenarioVivo(semente, defs);
  c.refazer(x, z, mundo, dia);
  return c;
};
const borboletas = (c: CenarioVivo): Ser[] => [...c.seres.values()].filter((s) => s.esp === 'borboleta');
const SEMENTES = [1, 7, 42, 99, 1234, 5005, 777, 31];

describe('R25 — as borboletas', () => {
  it('cada uma tem a casa numa flor, e nenhuma anda sozinha', () => {
    let vistas = 0;
    for (const s of SEMENTES) {
      const c = montar(s, s * 13, s % 40), bs = borboletas(c), flores = c.plantas.filter((p) => p.flor);
      vistas += bs.length;
      const grupos = new Map<string, number>();
      for (const b of bs) {
        expect(Math.min(...flores.map((f) => Math.hypot(f.x - b.casaX, f.z - b.casaZ))), `${b.id}, semente ${s}`).toBeLessThan(0.25);
        const g = b.id.slice(0, b.id.lastIndexOf(':'));
        grupos.set(g, (grupos.get(g) ?? 0) + 1);
      }
      // (o último grupo do teto da população pode vir cortado)
      if (c.seres.size < DEFS_CENA.populacao.max) for (const [g, n] of grupos) expect(n, g).toBeGreaterThanOrEqual(DEFS_CENA.especies.borboleta.enxame[0]);
    }
    expect(vistas).toBeGreaterThan(100);
  });

  it('a quantidade média é a de quando elas se espalhavam: só muda o lugar', () => {
    // A regra espalhada: toda célula florida, de 1 a 3 cada.
    const espalhada = structuredClone(DEFS_CENA) as { especies: { borboleta: { grupo?: number; enxame: number[] } } };
    delete espalhada.especies.borboleta.grupo;
    espalhada.especies.borboleta.enxame = [1, 3];
    let junta = 0, solta = 0, lugaresJunta = 0, lugaresSolta = 0;
    const lugares = (bs: Ser[]): number => new Set(bs.map((b) => b.id.split(':')[0])).size;
    for (let s = 1; s <= 40; s++) {
      const a = borboletas(montar(s, s * 37, (s * 11) % 50)), b = borboletas(montar(s, s * 37, (s * 11) % 50, espalhada as unknown as typeof DEFS_CENA));
      junta += a.length;
      solta += b.length;
      lugaresJunta += lugares(a);
      lugaresSolta += lugares(b);
    }
    expect(junta / solta).toBeGreaterThan(0.85);
    expect(junta / solta).toBeLessThan(1.15);
    expect(lugaresJunta).toBeLessThan(lugaresSolta * 0.45);
  });

  it('na virada da estação elas voam para as flores novas, sem salto', () => {
    for (const s of [42, 7, 1]) {
      const c = montar(s, s * 13, s % 40), antes = new Map<Ser, [number, number]>();
      const longe = { x: s * 13, z: s % 40, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };
      let trocaram = 0;
      for (let t = 0; t < 40; t += 0.1) {
        c.passo(0.1, longe, { posicao: Math.min(1.5, t / 10), noite: false }, mundo);
        for (const b of borboletas(c)) {
          const a = antes.get(b);
          if (a) {
            const d = Math.hypot(b.casaX - a[0], b.casaZ - a[1]);
            expect(d).toBeLessThan(0.1);
            if (d > 0) trocaram++;
          }
          antes.set(b, [b.casaX, b.casaZ]);
        }
      }
      expect(trocaram).toBeGreaterThan(0);
      const flores = c.plantas.filter((p) => p.flor), bs = borboletas(c).filter((b) => !b.embora);
      const fora = bs.filter((b) => Math.min(...flores.map((f) => Math.hypot(f.x - b.casaX, f.z - b.casaZ))) > 0.25);
      expect(fora.length, `semente ${s}`).toBe(0);
    }
  });

  it('LEVAR ÀS BORBOLETAS acha um grupo, com ela no seco a 4 m', () => {
    for (const s of SEMENTES) {
      const r = lugarDaCena(s, 'borboleta', s * 13, s % 40, mundo, dia)!;
      expect(r, `semente ${s}`).not.toBeNull();
      expect(r.n).toBeGreaterThanOrEqual(3);
      expect(mundo.prof(r.lobo.x, r.lobo.z)).toBeLessThanOrEqual(0.03);
      // Chegando lá, o jogo monta o mesmo grupo.
      expect(borboletas(montar(s, r.lobo.x, r.lobo.z)).some((b) => Math.hypot(b.casaX - r.ser.x, b.casaZ - r.ser.z) < 6)).toBe(true);
    }
  });
});
