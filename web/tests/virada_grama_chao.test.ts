import { describe, expect, it } from 'vitest';
import calendarioJson from '../src/data/calendario.json';
import { Tempo, misturaDeEstacao, type CalendarioConfig } from '../src/sim/tempo';

// Virada suave da grama e do chão (operador, 2026-12-14): a mesma rampa de
// `dias_de_virada` do B-L5, pela posição contínua na roda das estações.
const CAL = calendarioJson as unknown as CalendarioConfig;
const DIA = 86400;

describe('virada suave da grama e do chão', () => {
  it('a posição é a estação depois da rampa e anda sem degrau na virada', () => {
    const t = new Tempo(CAL, { segundos: 0 });
    const diasEstacao = t.estado().diasDaEstacao;
    const pos = (dias: number): number => new Tempo(CAL, { segundos: dias * DIA }).estado().posicaoEstacao;
    // Meio da estação: inteira.
    expect(pos(diasEstacao + 20)).toBe(1);
    expect(pos(2 * diasEstacao + 20)).toBe(2);
    // Na virada: começa na anterior e chega à atual em 7 dias, sem salto.
    expect(pos(diasEstacao)).toBeCloseTo(0, 6);
    expect(pos(diasEstacao + 3.5)).toBeCloseTo(0.5, 6);
    expect(pos(diasEstacao + 7)).toBeCloseTo(1, 6);
    let anterior = pos(diasEstacao - 1);
    for (let h = -24; h <= 8 * 24; h++) {
      const p = pos(diasEstacao + h / 24);
      expect(Math.abs(p - anterior)).toBeLessThan(0.02);
      anterior = p;
    }
  });

  it('a mistura dá a vizinha certa, também do inverno para a primavera', () => {
    expect(misturaDeEstacao(2, 4)).toEqual({ de: 2, para: 2, t: 0, atual: 2 });
    const m = misturaDeEstacao(1.25, 4);
    expect([m.de, m.para, m.atual]).toEqual([1, 2, 2]);
    expect(m.t).toBeCloseTo(0.25);
    const w = misturaDeEstacao(-0.5, 4);
    expect([w.de, w.para, w.atual]).toEqual([3, 0, 0]);
    expect(w.t).toBeCloseTo(0.5);
    expect(misturaDeEstacao(Number.NaN, 4)).toEqual({ de: 0, para: 0, t: 0, atual: 0 });
  });
});
