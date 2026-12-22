/** A altura do corpo na troca de apoio (chão, tronco-ponte, lâmina): sem salto num quadro (CB5). */
import { describe, expect, it } from 'vitest';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';

describe('CB5 — a altura ao trocar de apoio', () => {
  it('sobe e desce sem salto, chega ao apoio novo, e no mesmo apoio não atrasa', () => {
    for (const degrau of [0.4, -0.33]) {
      const a = new AlturaDoCorpo();
      let y = a.quadro(1 / 60, 'chao', 0, 0, 0), maior = 0;
      for (let k = 1; k <= 60; k++) {
        const n = a.quadro(1 / 60, 'ponte', degrau, k * 0.03, 0);
        maior = Math.max(maior, Math.abs(n - y));
        y = n;
      }
      expect(maior).toBeLessThan(0.1);
      expect(y).toBeCloseTo(degrau, 2);
    }
    const ladeira = new AlturaDoCorpo();
    for (let k = 0; k < 30; k++) expect(ladeira.quadro(1 / 60, 'chao', k * 0.05, k * 0.03, 0)).toBe(k * 0.05);
  });
  it('correndo por cima da água, o degrau da lâmina entre duas células também não salta', () => {
    for (const degrau of [0.1, -0.2]) {
      const a = new AlturaDoCorpo();
      let y = a.quadro(1 / 60, 'lamina', 0, 0, 0);
      for (let k = 1; k <= 60; k++) {
        const n = a.quadro(1 / 60, 'lamina', k < 9 ? 0 : degrau, k * 0.03, 0);
        expect(Math.abs(n - y)).toBeLessThan(0.05);
        y = n;
      }
      expect(y).toBeCloseTo(degrau, 2);
    }
  });
  it('o teleporte e a janela nova não deixam resto', () => {
    const a = new AlturaDoCorpo();
    a.quadro(1 / 60, 'chao', 0, 0, 0);
    expect(a.quadro(1 / 60, 'ponte', 5, 50, 0)).toBe(5);
  });
});
