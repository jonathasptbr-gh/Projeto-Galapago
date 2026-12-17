import { describe, expect, it } from 'vitest';
import {
  DEFS_MICRO, Microfauna, aguaComPeixes, beiraDoSapo, habitatEm, type ContextoMicro, type MundoMicro,
} from '../src/sim/microfauna';
import { AGUA_MICRO, ORDEM_AGUA_MICRO, arranqueDoPeixe, pulinhoDoSapo } from '../src/microfauna_view';

/**
 * B51: um lago de mentira — seco para x < 20; a grade molha de x = 20 (0,2 m)
 * a 40 (fundo depois); a lâmina VISÍVEL começa em x = 21 (`borda` = x − 21):
 * o metro de 20 a 21 é a faixa molhada sob o capim da margem. Hastes de junco
 * de x = 21 a 22,5, a cada 0,3 m em z, só para z < 0 (a touceira).
 */
const mundo: MundoMicro = {
  prof: (x) => (x < 20 ? 0 : x < 40 ? 0.25 : 2),
  borda: (x) => (x < 15 ? -Infinity : x - 21),
  bioma: () => 'planicie',
  junco: (x, z, raio) => {
    let melhor: { x: number; z: number } | null = null;
    let dMin = raio;
    for (let jx = 21; jx <= 22.5; jx += 0.3) {
      for (let jz = -30; jz < 0; jz += 0.3) {
        const d = Math.hypot(jx - x, jz - z);
        if (d <= dMin) {
          dMin = d;
          melhor = { x: jx, z: jz };
        }
      }
    }
    return melhor;
  },
};
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };

describe('B51 — o raso é dentro da lâmina visível', () => {
  it('a faixa molhada sob o capim da margem é beira, não raso; sem `borda` vale a grade', () => {
    expect(habitatEm(mundo, 20.5, 0)).toBe('beira');
    expect(habitatEm(mundo, 21.3, 0)).toBe('beira');
    expect(habitatEm(mundo, 21 + DEFS_MICRO.populacao.raso_borda_m + 0.1, 0)).toBe('raso');
    const { borda: _b, ...semBorda } = mundo;
    expect(habitatEm(semBorda, 20.5, 0)).toBe('raso');
  });

  it('o peixe e o lagostim só nascem dentro da lâmina, a ≥ raso_borda_m da margem visível', () => {
    const mf = new Microfauna(42);
    let n = 0;
    for (let z = -200; z <= 200; z += 20) {
      mf.refazer(26, z, mundo, ctx);
      for (const b of mf.bichos.values()) {
        if (b.esp !== 'peixe' && b.esp !== 'lagostim') continue;
        n++;
        expect(mundo.borda!(b.x, b.z)).toBeGreaterThanOrEqual(DEFS_MICRO.populacao.raso_borda_m);
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it('na beira do lago o peixe entra no anel mesmo com o teto cheio (o teto corta pelos mais longe)', () => {
    const mf = new Microfauna(7);
    mf.refazer(21, 0, mundo, ctx);
    expect(mf.bichos.size).toBeLessThanOrEqual(DEFS_MICRO.populacao.max);
    const peixes = [...mf.bichos.values()].filter((b) => b.esp === 'peixe');
    expect(peixes.length).toBeGreaterThan(3);
    expect(Math.min(...peixes.map((b) => Math.hypot(b.x - 21, b.z)))).toBeLessThan(8);
  });
});

describe('B51 — o sapo na linha d\'água ao lado do junco', () => {
  it('fica dentro da lâmina (meio corpo na água) e fora das hastes da touceira', () => {
    // O pé de junco na ponta da touceira (z < 0): o sapo fica na água logo além das hastes.
    const p = beiraDoSapo(mundo, 18.5, -1, { x: 21, z: -1 });
    const b = mundo.borda!(p.x, p.z);
    expect(b).toBeGreaterThanOrEqual(0.05);
    expect(b).toBeLessThanOrEqual(0.6);
    expect(mundo.junco(p.x, p.z, 0.45)).toBeNull();
    expect(Math.hypot(p.x - 21, p.z + 1)).toBeLessThanOrEqual(2.5);
  });

  it('todo sapo da beira do lago nasce assim', () => {
    const mf = new Microfauna(3);
    let n = 0;
    for (let z = -100; z <= 100; z += 10) {
      mf.refazer(19, z, mundo, ctx);
      for (const b of mf.bichos.values()) {
        if (b.esp !== 'sapo') continue;
        n++;
        const bo = mundo.borda!(b.casaX, b.casaZ);
        expect(bo).toBeGreaterThanOrEqual(0.05);
        expect(bo).toBeLessThanOrEqual(0.6);
      }
    }
    expect(n).toBeGreaterThan(3);
  });
});

describe('B51 — LEVAR À ÁGUA COM PEIXES', () => {
  it('acha a célula com peixe mais perto e deixa ela no seco, a 2,5–4,5 m dele', () => {
    const mf = new Microfauna(42);
    const r = aguaComPeixes(mf, 0, 0, mundo, ctx);
    expect(r).not.toBeNull();
    expect(mundo.prof(r!.lobo.x, r!.lobo.z)).toBe(0);
    const d = Math.hypot(r!.lobo.x - r!.peixe.x, r!.lobo.z - r!.peixe.z);
    expect(d).toBeGreaterThanOrEqual(2.5 - 1e-9);
    expect(d).toBeLessThanOrEqual(4.5 + 1e-9);
    expect(habitatEm(mundo, r!.peixe.x, r!.peixe.z)).toBe('raso');
    // Lá, o anel tem esse peixe (fora do susto de quem está parada).
    mf.refazer(r!.lobo.x, r!.lobo.z, mundo, ctx);
    expect([...mf.bichos.values()].some((b) => b.esp === 'peixe' && Math.hypot(b.x - r!.peixe.x, b.z - r!.peixe.z) < 0.01)).toBe(true);
  });

  it('no seco, sem água até o raio, nenhum', () => {
    const seco: MundoMicro = { ...mundo, prof: () => 0, borda: () => -Infinity };
    expect(aguaComPeixes(new Microfauna(1), 0, 0, seco, ctx, 40)).toBeNull();
  });
});

describe('B51 — silhueta, arranque e anel', () => {
  it('a chamada da água vem depois da lâmina (3) e da faixa do junco (4)', () => {
    expect(ORDEM_AGUA_MICRO).toBeGreaterThan(4);
    expect(AGUA_MICRO.alfaPeixe).toBeGreaterThan(AGUA_MICRO.alfaLagostim);
  });

  it('o peixe arranca a cada 5–9 s (0,5 s), com um anel; o sapo pula a cada 6–9 s', () => {
    for (const fase of [0, 0.3, 0.9]) {
      let arr = 0, anel = 0, pulos = 0;
      let antesA = false, antesP = false;
      for (let t = 0; t < 60; t += 0.05) {
        const a = arranqueDoPeixe(t, fase);
        if (a.u >= 0 && !antesA) arr++;
        antesA = a.u >= 0;
        if (a.anel < Infinity) {
          anel++;
          expect(a.anel).toBeLessThan(AGUA_MICRO.anelS);
        }
        const p = pulinhoDoSapo(t, fase);
        if (p.u >= 0 && !antesP) pulos++;
        antesP = p.u >= 0;
      }
      expect(arr).toBeGreaterThanOrEqual(6);
      expect(arr).toBeLessThanOrEqual(13);
      expect(anel).toBeGreaterThan(0);
      expect(pulos).toBeGreaterThanOrEqual(6);
      expect(pulos).toBeLessThanOrEqual(11);
    }
  });
});
