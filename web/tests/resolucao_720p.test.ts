import { describe, expect, it } from 'vitest';
import { LADO_MENOR_MAX, PERFIL, dprTravado } from '../src/qualidade';

/** O que `renderer.setSize(css, false)` faz com o `dpr` (three: `Math.floor`). */
const buffer = (css: number, dpr: number): number => Math.floor(css * dpr);

describe('resolução travada em 720p no lado menor', () => {
  it('S24 em pé (411 × 839 css): desenha 720 × 1470', () => {
    const dpr = dprTravado(PERFIL.dpr, 411, 839);
    expect(buffer(411, dpr)).toBe(LADO_MENOR_MAX);
    expect(buffer(839, dpr)).toBe(1470);
  });

  it('deitado e em monitor, o lado menor é a altura', () => {
    const dpr = dprTravado(PERFIL.dpr, 839, 411);
    expect(buffer(411, dpr)).toBe(720);
    const pc = dprTravado(PERFIL.dpr, 1920, 961);
    expect(buffer(961, pc)).toBe(720);
    // Proporção da janela mantida (1920/961 × 720 ≈ 1438,5).
    expect(Math.abs(buffer(1920, pc) - (1920 / 961) * 720)).toBeLessThan(1.5);
  });

  it('dá 720 exatos em qualquer tela maior que 360 css', () => {
    for (let menor = 361; menor <= 2160; menor++) {
      expect(buffer(menor, dprTravado(4, menor, menor * 2))).toBe(720);
    }
  });

  it('a tela pequena, que já desenha menos, segue com o dpr do perfil', () => {
    // Tela pequena: 320 css × 2 = 640, abaixo do teto.
    expect(dprTravado(PERFIL.dpr, 320, 640)).toBe(PERFIL.dpr);
  });
});
