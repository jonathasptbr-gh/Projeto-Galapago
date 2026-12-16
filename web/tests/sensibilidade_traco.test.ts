import { describe, expect, it } from 'vitest';
import { passoTraco } from '../src/sim/trajetoria';
import {
  sensibilidadeTraco,
  SENSIBILIDADE_TRACO_MAX,
  SENSIBILIDADE_TRACO_MIN,
  SENSIBILIDADE_TRACO_PADRAO,
} from '../src/sim/gestos';

describe('sensibilidade do traço (slider, 2026-12-15)', () => {
  it('padrão 1×, faixa 0,5× a 3×, passo 0,1', () => {
    expect(SENSIBILIDADE_TRACO_PADRAO).toBe(1);
    expect(sensibilidadeTraco(null)).toBe(1);
    expect(sensibilidadeTraco(undefined)).toBe(1);
    expect(sensibilidadeTraco('')).toBe(1);
    expect(sensibilidadeTraco('abc')).toBe(1);
    expect(sensibilidadeTraco('1.7')).toBe(1.7);
    expect(sensibilidadeTraco(2.04)).toBe(2);
    expect(sensibilidadeTraco(0.1)).toBe(SENSIBILIDADE_TRACO_MIN);
    expect(sensibilidadeTraco(9)).toBe(SENSIBILIDADE_TRACO_MAX);
  });

  it('o mesmo arrasto rende traço proporcional ao multiplicador', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    const um = passoTraco({ x: 0, y: 0 }, a, b, 2 * 1, 96)!;
    const dois = passoTraco({ x: 0, y: 0 }, a, b, 2 * 2, 96 * 2)!;
    expect(um.x).toBeCloseTo(20, 6);
    expect(dois.x).toBeCloseTo(40, 6);
  });
});
