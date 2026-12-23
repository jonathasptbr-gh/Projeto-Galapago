import { expect, it } from 'vitest';
import { patamarSemVolta } from '../src/sim/mapa/patamar_preso';

/** MA4: o lugar do gigante é recusado se fechar um patamar de onde não se volta. */
const poco = (raio: number, fundo: number, rampa = false) => (x: number, z: number): number => {
  const d = Math.hypot(x, z);
  if (d > raio) return 0;
  // A rampa corta a parede num lado, a ~27°.
  if (rampa && Math.abs(z) < 4 && x > 0) return -Math.min(fundo, (raio - x) * 0.5);
  return -fundo;
};

it('o poço fundo e largo prende; com rampa, raso para o pulo, ou menor que o recanto da regra, não', () => {
  expect(patamarSemVolta(0, 0, () => 0)).toBe(false);
  expect(patamarSemVolta(0, 0, poco(20, 5))).toBe(true);
  expect(patamarSemVolta(0, 0, poco(20, 5, true))).toBe(false);
  expect(patamarSemVolta(0, 0, poco(20, 0.7))).toBe(false);
  expect(patamarSemVolta(0, 0, poco(6, 5))).toBe(false);
});

it('o patamar alto de onde se pula para baixo tem volta; alto demais para o pulo, não', () => {
  expect(patamarSemVolta(0, 0, poco(20, -5))).toBe(false);
  expect(patamarSemVolta(0, 0, poco(20, -12))).toBe(true);
});
