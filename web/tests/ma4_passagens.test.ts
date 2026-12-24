import { expect, it } from 'vitest';
import { abrirPassagens, naPassagem, type Passagem } from '../src/sim/mapa/passagens_montanha';

/** MA4: no patamar de onde não se volta abre-se uma passagem; no que tem volta, não se mexe. */
const abrir = (h: (x: number, z: number) => number): Passagem[] => abrirPassagens(0, 0, 60, {
  com: (x, z, ps) => h(x, z) * (1 - naPassagem(ps, x, z)), liso: () => 0, dentro: (x, z) => Math.hypot(x, z) < 50,
});
const poco = (raio: number, fundo: number, rampa = false) => (x: number, z: number): number => {
  const d = Math.hypot(x, z);
  if (d > raio) return 0;
  // A rampa corta a parede num lado, a ~27°.
  if (rampa && Math.abs(z) < 4 && x > 0) return -Math.min(fundo, (raio - x) * 0.5);
  return -fundo;
};

it('o poço fundo e largo ganha uma passagem que cruza a parede; com rampa, raso para o pulo, ou menor que o recanto da regra, não', () => {
  const [p, ...resto] = abrir(poco(20, 5));
  expect(resto).toEqual([]);
  expect(Math.hypot(p.ax, p.az)).toBeLessThan(20);
  expect(Math.hypot(p.bx, p.bz)).toBeGreaterThan(20);
  // Por ela se anda sem parede: o chão com a passagem nunca passa de 45°.
  const h = poco(20, 5), chao = (x: number, z: number): number => h(x, z) * (1 - naPassagem([p], x, z));
  for (let t = 0; t < 1; t += 0.02) {
    const x = p.ax + t * (p.bx - p.ax), z = p.az + t * (p.bz - p.az);
    expect(Math.hypot(chao(x + 0.2, z) - chao(x - 0.2, z), chao(x, z + 0.2) - chao(x, z - 0.2)) / 0.4).toBeLessThan(1);
  }
  for (const q of [() => 0, poco(20, 5, true), poco(20, 0.7), poco(6, 5)]) expect(abrir(q)).toEqual([]);
});

it('o patamar alto de onde se pula para baixo tem volta; alto demais para o pulo, ganha passagem', () => {
  expect(abrir(poco(20, -5))).toEqual([]);
  expect(abrir(poco(20, -8))).toHaveLength(1);
});
