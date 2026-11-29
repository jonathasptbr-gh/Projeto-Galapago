import { describe, expect, it } from 'vitest';
import { Criatura } from '../src/sim/criatura';

function run(c: Criatura, seconds: number): boolean {
  let arrived = false;
  for (let i = 0; i < seconds * 60; i++) {
    if (c.update(1 / 60).arrived) arrived = true;
  }
  return arrived;
}

describe('criatura', () => {
  it('com afinidade alta, anda até o laser e sobe a afinidade', () => {
    const c = new Criatura(3);
    c.state.bond.affinity = 90;
    const start = c.state.bond.affinity;
    const it = c.receive({ kind: 'light', x: c.x + 2, z: c.z }, { x: c.x, z: c.z });
    expect(it.action).toBe('follow');
    expect(run(c, 3)).toBe(true);
    expect(c.state.bond.affinity).toBeGreaterThan(start);
  });

  it('com afinidade baixa, não segue o laser', () => {
    const c = new Criatura(4);
    c.state.bond.affinity = 8;
    const it = c.receive({ kind: 'light', x: c.x + 6, z: c.z + 2 }, { x: c.x, z: c.z });
    expect(it.action).not.toBe('follow');
  });

  it('é determinística com a mesma semente e os mesmos sinais', () => {
    const a = new Criatura(9);
    const b = new Criatura(9);
    const signal = { kind: 'light' as const, x: 1, z: 1 };
    a.receive(signal, { x: 0, z: 0 });
    b.receive(signal, { x: 0, z: 0 });
    run(a, 2);
    run(b, 2);
    expect(a.state.x).toBeCloseTo(b.state.x, 6);
    expect(a.state.z).toBeCloseTo(b.state.z, 6);
    expect(a.state.bond).toEqual(b.state.bond);
  });
});
