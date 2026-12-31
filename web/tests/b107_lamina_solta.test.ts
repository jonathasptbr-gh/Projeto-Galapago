import { describe, expect, it } from 'vitest';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { beirasEmVolta, type TrechoDaBeira } from './apoio/lamina_solta';

/**
 * B107: a lâmina acaba rente ao chão desenhado. No lado de fora da curva o
 * fundo subia até a beira em menos que um passo da malha (0,5 u), e a linha
 * d'água ficava 0,15 a 0,25 u no ar, com o leito à vista por baixo dela.
 */
const parteAcima = (b: readonly TrechoDaBeira[], alto: number): number => {
  const soma = (l: readonly TrechoDaBeira[]): number => l.reduce((n, p) => n + p.comprimento, 0);
  return soma(b.filter((p) => p.alto > alto)) / soma(b);
};

describe('B107: a beira da lâmina não fica no ar', () => {
  // Sem a regra, de 13% a 21% da beira passa de 0,12 u, e perto de 1% passa de 0,2 u.
  it.each([262301052, 42, 6, 2, 14])('semente %i: a linha d\'água em volta do começo encosta no chão', (s) => {
    const [x, z] = inicioDoMundo(s), b = beirasEmVolta(x, z, 56, s);
    expect(b.length).toBeGreaterThan(500);
    expect(parteAcima(b, 0.12)).toBeLessThan(0.01);
    expect(parteAcima(b, 0.2)).toBeLessThan(0.002);
  });

  // Com a beira no nível do vizinho mais alto, 2,4% e 0,8% dela passavam de 0,12 u, e nenhuma ficava enterrada.
  it.each([28, 1234])('semente %i: onde o rio desce depressa a beira desce com ele', (s) => {
    const [x, z] = inicioDoMundo(s), b = beirasEmVolta(x, z, 56, s);
    expect(parteAcima(b, 0.12)).toBeLessThan(0.001);
    expect(Math.min(...b.map((p) => p.alto))).toBeGreaterThan(-0.05);
  });

  it('entre duas lagoas que se encostam, o fundo é o da que dá a água, sem furo rente à margem', () => {
    // O fundo da vizinha de baixo punha a beira da de cima 1 u no ar.
    const b = beirasEmVolta(-226, -13, 8, 6);
    expect(b.length).toBeGreaterThan(50);
    expect(Math.max(...b.map((p) => p.alto))).toBeLessThan(0.3);
  });

  it('nem quando as duas lagoas são de rios diferentes', () => {
    // Com o fundo da vizinha, 12,8 u da beira passavam de 0,2 u; o que sobra tem outra causa.
    const altas = beirasEmVolta(-643, 656.5, 20, 121).filter((p) => p.alto > 0.2);
    expect(altas.reduce((n, p) => n + p.comprimento, 0)).toBeLessThan(8);
  });

  it('no trecho do relato, a beira de fora da curva fica rente', () => {
    const b = beirasEmVolta(449, -160, 8, 262301052);
    expect(b.length).toBeGreaterThan(50);
    expect(Math.max(...b.map((p) => p.alto))).toBeLessThan(0.115);
  });
});
