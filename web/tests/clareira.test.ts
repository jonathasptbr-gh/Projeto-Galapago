import { describe, expect, it } from 'vitest';
import {
  atualizarForcas,
  contarAtivos,
  criarForcas,
  distanciaAoAlvo,
  forcaAlvo,
  NUCLEO_CLAREIRA,
} from '../src/sim/clareira';

describe('clareira — força gradual do disco de polígonos', () => {
  const linha = (xs: number[]) => xs.map((x) => ({ centro: [x, 0] as [number, number] }));

  it('distância ao animal é 2D e simples', () => {
    expect(distanciaAoAlvo(3, 4, 0, 0)).toBe(5);
    expect(distanciaAoAlvo(0, 0, 0, 0)).toBe(0);
  });

  it('força-alvo: 1 no miolo, 0 no raio, suave no meio', () => {
    expect(NUCLEO_CLAREIRA).toBe(0.35);
    expect(forcaAlvo(0, 2)).toBe(1);
    expect(forcaAlvo(2 * 0.35, 2)).toBe(1);
    expect(forcaAlvo(2, 2)).toBe(0);
    expect(forcaAlvo(3, 2)).toBe(0);
    expect(forcaAlvo(1.3, 2)).toBeGreaterThan(0);
    expect(forcaAlvo(1.3, 2)).toBeLessThan(1);
    expect(forcaAlvo(0, Number.NaN)).toBe(0);
  });

  it('a força caminha até o alvo (ativação gradual), sem pular', () => {
    const poligonos = linha([0, 1, 3]);
    const forcas = criarForcas(poligonos.length);
    // Uma passada curta já muda, mas não chega ao alvo (exceto o de fora).
    expect(atualizarForcas(poligonos, forcas, 0, 0, 2, 1 / 60)).toBe(true);
    expect(forcas[0]).toBeGreaterThan(0);
    expect(forcas[0]).toBeLessThan(1);
    expect(forcas[2]).toBe(0);
    // 60 passos de 1/60 s: o miolo chega perto de 1 e a beirada perto do alvo.
    for (let i = 0; i < 60; i++) atualizarForcas(poligonos, forcas, 0, 0, 2, 1 / 60);
    expect(forcas[0]).toBeGreaterThan(0.98);
    expect(forcas[1]).toBeCloseTo(forcaAlvo(1, 2), 2);
    // Desligar também é gradual: o polígono de fora do raio não pula a 0.
    forcas[1] = 1;
    atualizarForcas(poligonos, forcas, 10, 0, 2, 1 / 60);
    expect(forcas[1]).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) atualizarForcas(poligonos, forcas, 10, 0, 2, 1 / 60);
    expect(forcas[1]).toBeLessThan(0.01);
  });

  it('o disco é do ANIMAL, não da câmera (não há câmera na conta)', () => {
    const poligonos = linha([-2, -1, 0, 1, 2]);
    const forcas = criarForcas(poligonos.length);
    for (let i = 0; i < 60; i++) atualizarForcas(poligonos, forcas, 0, 0, 2, 1 / 60);
    expect(forcas[2]).toBeGreaterThan(0.98);
    expect(forcas[3]).toBeGreaterThan(0.8);
    expect(forcas[0]).toBeLessThan(0.01);
    // O animal anda: o disco acompanha.
    for (let i = 0; i < 120; i++) atualizarForcas(poligonos, forcas, 2, 0, 2, 1 / 60);
    expect(forcas[4]).toBeGreaterThan(0.98);
    expect(forcas[2]).toBeLessThan(0.01);
  });

  it('raio inválido não move nada', () => {
    const poligonos = linha([0, 1]);
    const forcas = criarForcas(2);
    expect(atualizarForcas(poligonos, forcas, 0, 0, Number.NaN, 1 / 60)).toBe(false);
    expect(atualizarForcas(poligonos, forcas, 0, 0, -5, 1 / 60)).toBe(false);
    expect(contarAtivos(forcas)).toBe(0);
  });
});
