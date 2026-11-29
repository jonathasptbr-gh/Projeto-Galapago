import { describe, expect, it } from 'vitest';
import { WORLD, grassSpots, heightAt, isWater, rockSpots, startPoint, treeSpots } from '../src/sim/world';

describe('mundo procedural', () => {
  it('é determinístico com a mesma semente', () => {
    expect(heightAt(3, -2)).toBe(heightAt(3, -2));
    expect(treeSpots(42)).toEqual(treeSpots(42));
    expect(grassSpots(42)).toEqual(grassSpots(42));
  });

  it('tem terra no centro e água na borda', () => {
    expect(heightAt(0, 0)).toBeGreaterThan(WORLD.water);
    expect(isWater(WORLD.half - 1, 0)).toBe(true);
    expect(isWater(0, WORLD.half - 1)).toBe(true);
  });

  it('o ponto inicial é terra firme', () => {
    const p = startPoint();
    expect(isWater(p.x, p.z)).toBe(false);
    expect(heightAt(p.x, p.z)).toBeGreaterThan(0.25);
  });

  it('gera uma mata e vegetação suficientes para a fatia', () => {
    const trees = treeSpots();
    const grass = grassSpots();
    const rocks = rockSpots();
    expect(trees.length).toBeGreaterThan(120);
    expect(grass.length).toBeGreaterThan(250);
    expect(rocks.length).toBeGreaterThan(20);
    for (const t of trees.slice(0, 50)) {
      expect(isWater(t.x, t.z)).toBe(false);
    }
  });
});
