import { describe, expect, it } from 'vitest';
import { RAJADA, corDaMeta, custoDaRajada, fracaoRefeita, resumirRegime } from '../src/sim/potencial';

describe('as réguas', () => {
  it('a cor é a da meta de 75, pelo número que a tela mostra', () => {
    expect([80, 74.6, 74.4, 66, 65.4].map(corDaMeta)).toEqual(['verde', 'verde', 'amarelo', 'amarelo', 'vermelho']);
  });

  it('a rajada tira a parte fixa da conta', () => {
    // 35 ms fixos (envio, sincronização, relógio baixo) e 12 ms por quadro.
    expect(custoDaRajada(35 + 12, 35 + 12 * RAJADA)).toBeCloseTo(12);
    expect(custoDaRajada(20, 19)).toBe(0);
  });
});

describe('a sombra do sol', () => {
  it('conta só os passes entre os dois instantes', () => {
    expect(fracaoRefeita({ passes: 100, refeitas: 90 }, { passes: 200, refeitas: 130 })).toBe(0.4);
    expect(fracaoRefeita({ passes: 100, refeitas: 90 }, { passes: 100, refeitas: 90 })).toBeNull();
  });
});

describe('a CPU do desenho', () => {
  /** `n` desenhos em que a etapa `e` leva `ms` e as outras 1. */
  const serie = (n: number, e: number, ms: number): number[] => Array.from({ length: n * 8 }, (_, i) => (i % 8 === e ? ms : 1));

  it('as etapas somam a média, e a mediana não segue o quadro que engasgou', () => {
    const r = resumirRegime([...serie(4, 4, 4), ...serie(1, 4, 104)])!;
    expect(r).toMatchObject({ desenhos: 5, ms: 11, media_ms: 31 });
    expect(r.etapas).toEqual({ espelho: 1, matrizes: 1, cortes: 1, percurso: 1, sombra: 24, cena: 1, agua: 1, pos: 1 });
    expect(resumirRegime([])).toBeNull();
  });
});
