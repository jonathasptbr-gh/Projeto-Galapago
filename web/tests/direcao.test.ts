import { describe, expect, it } from 'vitest';
import { indice, setor } from '../src/sim/direcao';

describe('direções de 45°', () => {
  it('cardinais e diagonais', () => {
    expect(setor({ x: 1, y: 0 })).toBe('east');
    expect(setor({ x: 0, y: 1 })).toBe('south');
    expect(setor({ x: -1, y: 0 })).toBe('west');
    expect(setor({ x: 0, y: -1 })).toBe('north');
    expect(setor({ x: 1, y: 1 })).toBe('south-east');
    expect(setor({ x: 1, y: -1 })).toBe('north-east');
    expect(setor({ x: -1, y: 1 })).toBe('south-west');
    expect(setor({ x: -1, y: -1 })).toBe('north-west');
  });

  it('zero e não finito caem no sul', () => {
    expect(setor({ x: 0, y: 0 })).toBe('south');
    expect(setor({ x: NaN, y: 0 })).toBe('south');
  });

  it('fronteira de 22,5°', () => {
    const quase = { x: Math.cos((22.4 * Math.PI) / 180), y: Math.sin((22.4 * Math.PI) / 180) };
    const passou = { x: Math.cos((22.6 * Math.PI) / 180), y: Math.sin((22.6 * Math.PI) / 180) };
    expect(setor(quase)).toBe('east');
    expect(setor(passou)).toBe('south-east');
  });

  it('índice', () => {
    expect(indice('east')).toBe(0);
    expect(indice('south')).toBe(2);
    expect(indice('north-east')).toBe(7);
    expect(indice('cima')).toBe(-1);
  });
});
