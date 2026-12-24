import { describe, expect, it } from 'vitest';
import { GLSL_RASTEIRA_VENTO } from '../src/cenario_vivo_view';
import { FOLGA_DINAMICA } from '../src/grama_view';
import { FLOR_ACENO, FLOR_CONTATO, GLSL_FLOR_VENTO } from '../src/sim/flor_vento';
import { GLSL_PASSAGEM, PASSAGEM_RAIO, PASSAGEM_VIDA, Passagem, mola } from '../src/sim/passagem';
import { PORTES } from '../src/sim/vento_porte';
import { smoothstep } from '../src/sim/rng';
import { Glsl } from './apoio/glsl';

/** O aceno que o jogo manda à GPU (m, xz), com a passada dada. */
const aceno = (p: Passagem, x: number, z: number, h = 0.15): number[] => new Glsl(GLSL_PASSAGEM + 'vec2 florAceno' + GLSL_FLOR_VENTO.split('vec2 florAceno')[1])
  .por({ uPassagem: p.dados, uPassagemCaixa: p.caixa, uPassagemGrupos: p.grupos }).funcao<number[]>('florAceno')([x, z], h);
const forca = (v: number[]): number => Math.hypot(v[0], v[1]);

describe('FL1 — a flor acena quando a criatura passa', () => {
  it('parada ao lado: a ponta vai para longe do corpo, pouco, e só perto', () => {
    const p = new Passagem();
    p.atualizar(1, 0, 0, true);
    const perto = aceno(p, 0.2, 0);
    expect(perto[0]).toBeGreaterThan(0.02);
    expect(perto[1]).toBeCloseTo(0, 6);
    // De leve: no máximo FLOR_ACENO × a altura, e o ângulo não passa de ~25°.
    for (const d of [0.05, 0.12, 0.2, 0.3]) expect(forca(aceno(p, 0, d))).toBeLessThanOrEqual(FLOR_ACENO * 0.15 + 1e-6);
    expect(FLOR_ACENO).toBeLessThanOrEqual(0.42);
    expect(forca(aceno(p, FLOR_CONTATO[1] + 0.01, 0))).toBe(0);
    // O contato cabe na caixa da passada, que o shader usa para pular a flor longe.
    expect(FLOR_CONTATO[1]).toBeLessThanOrEqual(PASSAGEM_RAIO[1]);
  });

  it('passou: volta por uma mola curta, sem vaivém que continue', () => {
    const p = new Passagem();
    // Passa ao lado da flor em (0, 0,25) e segue reto.
    const na: number[] = [];
    for (let q = 0; q <= 120; q++) {
      p.atualizar(q / 30, -1.5 + (q / 30) * 1.5, 0, true);
      na.push(aceno(p, 0, 0.25)[1]);
    }
    const pico = Math.max(...na);
    expect(pico).toBeGreaterThan(0.02);
    // Longe dela há mais que a vida da memória: parada e de pé.
    expect(na.slice(Math.round((1.5 + PASSAGEM_VIDA) * 30)).every((v) => v === 0)).toBe(true);
    // Um contrabalanço pequeno no máximo: o que passa do repouso é bem menos que a ida.
    expect(-Math.min(...na)).toBeLessThan(0.3 * pico);
    let trocas = 0, lado = 1;
    for (const v of na) if (Math.abs(v) > 0.05 * pico && Math.sign(v) !== lado) { lado = -lado; trocas++; }
    expect(trocas).toBeLessThanOrEqual(2);
  });

  it('a conta do shader é a mola da vegetação alta, com o contato da flor', () => {
    const p = new Passagem();
    p.atualizar(0, 0, 0, true);
    p.atualizar(0.2, 2, 0, true);
    const d = 0.25, esperado = (1 - smoothstep(FLOR_CONTATO[0], FLOR_CONTATO[1], d)) * mola(0.2) * FLOR_ACENO * 0.15;
    expect(aceno(p, 0, d)[1]).toBeCloseTo(esperado, 4);
  });

  it('as duas camadas de flor acenam, e a caixa da grama conta o aceno', () => {
    expect(GLSL_RASTEIRA_VENTO).toContain('if (aRasteira.y > 0.5) rasteiraEmpurra += florAceno(rasteiraBase.xz, rasteiraH) * rasteiraPeso;');
    // A flor mais alta: tamanho 0,1 × escala 1,2 × 1,5.
    expect(FOLGA_DINAMICA.flores).toBeGreaterThan(PORTES.capim.teto + FLOR_ACENO * 0.18);
  });
});
