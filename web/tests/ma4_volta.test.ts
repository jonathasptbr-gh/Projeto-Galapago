import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { FAIXAS_DA_GRADE, gradeDaMontanha, medirFaixa } from './apoio/grade_montanha';
import { saiDoRecanto } from './apoio/saida_do_recanto';

/** MA4: o chão com as formações e as pedras no lugar. As três sementes da MA1 passam pela mesma grade em `ma1_montanha`. */
afterEach(() => { MONTANHA.ligada = false; });

// As que prenderam enquanto a regra era escrita: uma pela parede, duas por um canto de chão entre a pedra e a queda,
// e as quatro últimas por um patamar grande cercado de parede, que hoje ganha passagem (`abrirPassagens`).
describe.each([20261130, 1234, 21, 6, 103, 713, 4])('semente %i', (s) => {
  it.each(FAIXAS_DA_GRADE)('as alturas da grade, faixa %i', (f) => {
    MONTANHA.ligada = true;
    expect(medirFaixa(s, primeiraMontanha(s), f).every(Number.isFinite)).toBe(true);
  }, 60_000);

  it('nada prende e o cume se alcança a pé', () => {
    MONTANHA.ligada = true;
    const g = gradeDaMontanha(s, primeiraMontanha(s));
    // O canto que a grade aponta vale se for miúdo e a criatura sair dele no jogo.
    expect(g.presos.filter((p) => p.area > 1 || !saiDoRecanto(s, p.x, p.z))).toEqual([]);
    expect(g.cumeAPe).toBe(true);
    expect(g.penhasco).toBeGreaterThan(0.15);
    expect(g.penhasco).toBeLessThan(0.25);
  }, 60_000);
});
