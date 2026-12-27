import { describe, expect, it } from 'vitest';
import { RAJADA, corDaMeta, custoDaRajada, deAcordoComATela, fracaoRefeita, resumirRegime } from '../src/sim/potencial';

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

describe('a trava do FPS potencial do registro', () => {
  const sessenta = { media_ms: 1000 / 60.2, p95_ms: 16.8 };

  it('segurou 60: nunca sai abaixo do que a tela mostrou, e com folga medida vale a medida', () => {
    for (const medido of [19.6, 34]) expect(deAcordoComATela(medido, sessenta)).toBeCloseTo(60.2, 6);
    expect(deAcordoComATela(100, sessenta)).toBe(100);
    // Um engasgo de 400 ms num lugar que segura 60 não é queda.
    expect(deAcordoComATela(95.2, { media_ms: 18.1, p95_ms: 16.7 })).toBe(95.2);
    expect(deAcordoComATela(40, null)).toBe(40);
  });

  it('caiu de 60: nunca sai acima de 60, nem abaixo do que a tela mostrou', () => {
    expect(deAcordoComATela(125, { media_ms: 26.7, p95_ms: 33.4 })).toBe(60);
    expect(deAcordoComATela(19.8, { media_ms: 26.7, p95_ms: 33.4 })).toBeCloseTo(37.5, 1);
    // Os quadros vêm em degraus de 16,7 e 33,3: 30 na tela pode ser um quadro de 20 ms, e vale a medida.
    expect(deAcordoComATela(50, { media_ms: 33.3, p95_ms: 33.4 })).toBe(50);
    expect(deAcordoComATela(100, { media_ms: 18.2, p95_ms: 33.3 })).toBe(60);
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
