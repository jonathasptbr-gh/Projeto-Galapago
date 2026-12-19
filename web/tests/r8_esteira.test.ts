import { describe, expect, it } from 'vitest';
import { correntezaNoObstaculo, pedraNoRio, pontosPertoDaPedra, type Capsula } from '../src/sim/agua_esteira';
import { capsulaDoItem, obstaculosNaAgua, velocidadeCorrenteza } from '../src/sim/agua_fluidez';
import { rotuloRioPedra } from '../src/testes_versao';

/**
 * R8 (o que ficou): a pedra e o tronco na água como cápsula, com a correnteza
 * do OBJETO, e o botão LOBO NO RIO COM PEDRA.
 */
const pedra: Capsula = { ax: -0.1, az: 0, bx: 0.1, bz: 0, r: 0.4 };

describe('R8 — pedra e tronco no rio: cápsula e correnteza do objeto', () => {
  it('a correnteza é a do OBJETO: pedra da beira (centro parado) pega o lado do rio', () => {
    // Beira em x < 0 (N2: velocidade zero), rio correndo para +Z em x > 0.
    const fluxo = (x: number): number[] | null => (x > 0.3 ? [0, 1, 1.2, 0] : x > -1 ? [0, 0, 0, 0] : null);
    const c = correntezaNoObstaculo(pedra, fluxo);
    expect(c.v).toBeCloseTo(1.2, 6);
    expect(c.fx).toBeCloseTo(0, 6);
    expect(c.fz).toBeCloseTo(1, 6);
    // Sem água corrente em volta: lago (v 0), sem direção inventada.
    expect(correntezaNoObstaculo(pedra, () => [0, 0, 0, 0])).toEqual({ fx: 0, fz: 0, v: 0 });
  });

  it('obstaculosNaAgua: tronco vira cápsula da raiz à ponta e leva a correnteza', () => {
    // Rio em x > 2 correndo para −Z; a raiz do tronco fica na beira seca (x = 0).
    const agua = (x: number): unknown => (x > 2 ? { direcao: { x: 0, y: -1 }, declive: 0.06, tipo: 'rio' } : null);
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', x: 0, z: 5, giro: 0, escala: [0.62, 0.62, 0.62] };
    const [o] = obstaculosNaAgua([tronco], agua);
    expect(o.cap).toBeDefined();
    expect(o.cap!.ax).toBeCloseTo(0, 6);
    expect(o.cap!.bx).toBeCloseTo(3.7 * 0.62, 6);
    expect(o.cap!.bz).toBeCloseTo(5, 6);
    expect(o.corr!.v).toBeCloseTo(velocidadeCorrenteza(0.06), 6);
    expect(o.corr!.fz).toBeCloseTo(-1, 6);
    expect(o.pedra).toBe(false);
    // O giro manda o +X local: giro π/2 → o tronco aponta para −Z.
    const c = capsulaDoItem({ ...tronco, giro: Math.PI / 2 });
    expect(c.bx).toBeCloseTo(0, 6);
    expect(c.bz).toBeCloseTo(5 - 3.7 * 0.62, 6);
  });

  it('LOBO NO RIO COM PEDRA: a pedra do rio mais rápido; o lobo ao lado dela', () => {
    const cap = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.4 };
    const lista = [
      { x: 0, z: 0, raio: 0.4, cap, corr: { fx: 0, fz: 1, v: 0.2 }, pedra: true },
      { x: 9, z: 0, raio: 0.4, cap: { ...cap, ax: 9, bx: 9 }, corr: { fx: 0, fz: 1, v: 1.4 }, pedra: false },
      { x: 5, z: 0, raio: 0.4, cap: { ...cap, ax: 5, bx: 5 }, corr: { fx: 0, fz: 1, v: 0.9 }, pedra: true },
    ];
    expect(pedraNoRio(lista)).toBe(lista[2]);
    expect(pedraNoRio([lista[1]])).toBe(lista[1]);
    expect(pedraNoRio([lista[0]])).toBeNull();
    const [p] = pontosPertoDaPedra(lista[2]);
    // Ao lado (x), um pouco rio acima (−Z).
    expect(Math.abs(p[0] - 5)).toBeCloseTo(1.6, 6);
    expect(p[1]).toBeLessThan(0);
    expect(rotuloRioPedra()).toBe('LOBO NO RIO COM PEDRA');
    expect(rotuloRioPedra(null)).toBe('LOBO NO RIO COM PEDRA: NADA AQUI');
    expect(rotuloRioPedra(1.26, true)).toBe('LOBO NO RIO COM PEDRA: PEDRA · 1,3 U/S');
  });
});
