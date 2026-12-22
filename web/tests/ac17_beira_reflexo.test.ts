import { describe, expect, it } from 'vitest';
import { beiraComReflexo } from '../src/sim/beira_reflexo';

/** Um lago de x ∈ [10, 14] (todo z); a câmera em +x. */
const lago = (x: number): number => (x >= 10 && x <= 14 ? 0.6 : 0);

const sim = (): boolean => true;

describe('AC17 — LEVAR À BEIRA DO LAGO COM ÁRVORES', () => {
  it('escolhe a árvore da margem de lá (água entre ela e a câmera) e põe ela no seco do lado da câmera', () => {
    const arvores = [
      { x: 30, z: 0 }, // do lado da câmera: a água fica atrás dela, não reflete
      { x: 8, z: 5 }, // na margem de lá
      { x: -20, z: 0 }, // longe da água
    ];
    const r = beiraComReflexo(arvores, 25, 0, { x: 1, z: 0 }, (x) => lago(x), sim, sim)!;
    expect(r.arvore).toEqual({ x: 8, z: 5 });
    expect(lago(r.lobo.x)).toBe(0);
    expect(r.lobo.x).toBeGreaterThan(14);
    expect(r.lobo.x - 14).toBeLessThanOrEqual(2.5);
    expect(r.lobo.z).toBe(5);
    expect(r.agua).toBeGreaterThanOrEqual(4);
  });

  it('a câmera do outro lado escolhe a outra margem', () => {
    const r = beiraComReflexo([{ x: 8, z: 0 }, { x: 16, z: 0 }], 14, 0, { x: -1, z: 0 }, (x) => lago(x), sim, sim)!;
    expect(r.arvore.x).toBe(16);
    expect(r.lobo.x).toBeLessThan(10);
  });

  it('sem árvore na beira, árvore dentro da água, lago largo demais ou estreito demais: nada', () => {
    expect(beiraComReflexo([{ x: 0, z: 0 }], 0, 0, { x: 1, z: 0 }, (x) => lago(x), sim, sim)).toBeNull();
    expect(beiraComReflexo([{ x: 12, z: 0 }], 0, 0, { x: 1, z: 0 }, (x) => lago(x), sim, sim)).toBeNull();
    expect(beiraComReflexo([{ x: 8, z: 0 }], 0, 0, { x: 1, z: 0 }, (x) => (x >= 10 && x <= 18 ? 1 : 0), sim, sim), 'a árvore fora da tela').toBeNull();
    expect(beiraComReflexo([{ x: 8, z: 0 }], 0, 0, { x: 1, z: 0 }, (x) => (x >= 10 && x <= 11 ? 1 : 0), sim, sim)).toBeNull();
    expect(beiraComReflexo([{ x: 8, z: 0 }], 25, 0, { x: 1, z: 0 }, (x) => lago(x), () => false, sim), 'rio').toBeNull();
    expect(beiraComReflexo([{ x: 8, z: 0 }], 25, 0, { x: 1, z: 0 }, (x) => lago(x), sim, () => false), 'pedra no lugar dela').toBeNull();
    expect(beiraComReflexo([{ x: 8, z: 0 }], 500, 0, { x: 1, z: 0 }, (x) => lago(x), sim, sim)).toBeNull();
  });
});
