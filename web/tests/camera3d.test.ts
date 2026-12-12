import { describe, expect, it } from 'vitest';
import { distanciaMinimaCameraAuto } from '../src/sim/camera3d';

const near = (a: number, b: number, eps = 1e-5) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('distância mínima do giro automático (2026-12-01)', () => {
  it('no zoom máximo gira com um caminho curto', () => {
    near(distanciaMinimaCameraAuto(8), 10, 1e-9);
  });

  it('no zoom afastado mantém os 56 px de sempre', () => {
    near(distanciaMinimaCameraAuto(25), 56, 1e-9);
  });

  it('no meio da faixa é linear (altura 16,5 → 33 px)', () => {
    near(distanciaMinimaCameraAuto(16.5), 33, 1e-9);
    // Um passo a mais na altura anda sempre o mesmo tanto em px.
    const passo = distanciaMinimaCameraAuto(17) - distanciaMinimaCameraAuto(16);
    near(passo, 46 / 17, 1e-9);
  });

  it('grampeia fora da faixa e cai no máximo com altura inválida', () => {
    near(distanciaMinimaCameraAuto(0), 10, 1e-9);
    near(distanciaMinimaCameraAuto(-30), 10, 1e-9);
    near(distanciaMinimaCameraAuto(40), 56, 1e-9);
    near(distanciaMinimaCameraAuto(Number.NaN), 56, 1e-9);
    near(distanciaMinimaCameraAuto(Number.POSITIVE_INFINITY), 56, 1e-9);
  });
});
