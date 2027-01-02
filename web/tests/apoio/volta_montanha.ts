import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, montanhasPorPerto, primeiraMontanha, type Macico } from '../../src/sim/mapa/montanha';
import { FAIXAS_DA_GRADE, gradeDaMontanha, medirFaixa } from './grade_montanha';
import { saiDoRecanto } from './saida_do_recanto';

/**
 * Os casos da volta na montanha, por semente. Parede ela tem de ter (15% do núcleo ou mais) e não há teto: o que a
 * segura é que nada prende, o cume se alcança a pé, todo caminho se anda de ponta a ponta sem sair da largura dele e
 * quase todo o chão andável se alcança. `qual`: a primeira montanha (0) ou a enésima mais perto dela.
 */
export function provarVolta(sementes: readonly number[], qual = 0): void {
  const montanha = (s: number): Macico => { const p = primeiraMontanha(s); return montanhasPorPerto(p.x, p.z, 3000, s)[qual]; };
  afterEach(() => { MONTANHA.ligada = false; });

  describe.each(sementes)('semente %i', (s) => {
    it.each(FAIXAS_DA_GRADE)('as alturas da grade, faixa %i', (f) => {
      MONTANHA.ligada = true;
      expect(medirFaixa(s, montanha(s), f).every(Number.isFinite)).toBe(true);
    }, 60_000);

    // Andando, pulando para cima e caindo dos paredões, com as pedras que barram no lugar.
    it('nada prende, o cume se alcança a pé e os caminhos estão livres', () => {
      MONTANHA.ligada = true;
      const g = gradeDaMontanha(s, montanha(s));
      // O canto que a grade aponta vale se for miúdo e a criatura sair dele no jogo.
      expect(g.presos.filter((p) => p.area > 1 || !saiDoRecanto(s, p.x, p.z))).toEqual([]);
      expect(g.cumeAPe).toBe(true);
      expect(g.cortados).toEqual([]);
      expect(g.alcance).toBeGreaterThan(0.98);
      expect(g.penhasco).toBeGreaterThan(0.15);
    }, 60_000);
  });
}
