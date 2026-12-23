import { afterEach, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { gradeDaMontanha } from './apoio/grade_montanha';

/** MA4: o chão com as formações e as pedras no lugar. As três sementes da MA1 passam pela mesma grade em `ma1_montanha`. */
afterEach(() => { MONTANHA.ligada = false; });

// As que prenderam enquanto a regra era escrita: uma pela parede, duas por um canto de chão entre a pedra e a queda,
// e as quatro últimas por um patamar grande cercado de parede, que hoje ganha passagem (`abrirPassagens`).
it.each([20261130, 1234, 21, 6, 103, 713, 4])('semente %i: nada prende e o cume se alcança a pé', (s) => {
  MONTANHA.ligada = true;
  const g = gradeDaMontanha(s, primeiraMontanha(s));
  expect(g.presos).toEqual([]);
  expect(g.cumeAPe).toBe(true);
  expect(g.penhasco).toBeGreaterThan(0.15);
  expect(g.penhasco).toBeLessThan(0.25);
}, 60_000);
