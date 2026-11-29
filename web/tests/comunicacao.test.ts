import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import {
  affinityBand,
  bondAfter,
  interpret,
  moodAfterSignal,
  type Bond,
  type Mood,
  type Personality,
} from '../src/sim/comunicacao';

const mood: Mood = { fear: 0.25, curiosity: 0.55, stress: 0.1 };
const personality: Personality = { boldness: 0.6, patience: 0.5, stubbornness: 0.3 };

describe('comunicação sensorial', () => {
  it('classifica a afinidade', () => {
    expect(affinityBand(10)).toBe('low');
    expect(affinityBand(50)).toBe('medium');
    expect(affinityBand(90)).toBe('high');
  });

  it('afinidade alta segue o laser sem atraso perceptível', () => {
    const bond: Bond = { affinity: 90, trust: 0.8 };
    const it = interpret({ kind: 'light', x: 2, z: 1 }, mood, personality, bond, 1, new Rng(1));
    expect(it.action).toBe('follow');
    expect(it.delay).toBeLessThan(0.2);
  });

  it('afinidade baixa não obedece o laser', () => {
    const bond: Bond = { affinity: 10, trust: 0.1 };
    let follows = 0;
    for (let seed = 0; seed < 100; seed++) {
      const it = interpret({ kind: 'light', x: 2, z: 1 }, mood, personality, bond, 1, new Rng(seed));
      if (it.action === 'follow') follows++;
    }
    expect(follows).toBe(0);
  });

  it('repetir o mesmo sinal pode gerar recusa mesmo com afinidade alta', () => {
    const bond: Bond = { affinity: 90, trust: 0.8 };
    const stubborn: Personality = { boldness: 0.3, patience: 0.2, stubbornness: 1 };
    let refused = 0;
    for (let seed = 0; seed < 100; seed++) {
      const it = interpret({ kind: 'light', x: 2, z: 1 }, mood, stubborn, bond, 5, new Rng(seed));
      if (it.action === 'ignore' || it.action === 'hesitate') refused++;
    }
    expect(refused).toBeGreaterThan(0);
  });

  it('calma reduz o medo', () => {
    const before: Mood = { fear: 0.8, curiosity: 0.3, stress: 0.5 };
    const after = moodAfterSignal({ kind: 'sound', tone: 'calm' }, before, 'medium');
    expect(after.fear).toBeLessThan(before.fear);
    expect(after.stress).toBeLessThan(before.stress);
  });

  it('chegar ao destino sobe a afinidade', () => {
    const bond: Bond = { affinity: 40, trust: 0.2 };
    const after = bondAfter(bond, { action: 'follow', delay: 0.4, confidence: 0.6, reason: 'teste' }, true);
    expect(after.affinity).toBeGreaterThan(bond.affinity);
  });
});
