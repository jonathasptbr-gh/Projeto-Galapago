import { describe, expect, it } from 'vitest';
import { passoTraco } from '../src/sim/trajetoria';
import { type Vec2, v2 } from '../src/sim/vec';

const p = (x: number, y: number): Vec2 => v2(x, y);

/**
 * O "VAI E VEM" do traço (2026-11-30): quando a projeção tela→chão falha, o
 * ponto devolvido virava a posição do corpo e o delta entre dois eventos de
 * ponteiro era uma tela inteira. `passoTraco` é a conta pura que o traço do
 * gesto usa: delta acumulado, com teto por passo.
 */
describe('passo do traço — delta acumulado com teto', () => {
  it('passo normal devolve último + (b - a) * ganho', () => {
    const ultimo = p(100, 100);
    const a = p(10, 10);
    const b = p(14, 13);
    expect(passoTraco(ultimo, a, b, 1, 96)).toEqual(p(104, 103));
    expect(passoTraco(ultimo, a, b, 2, 96)).toEqual(p(108, 106));
    // Sem delta (dedo parado) o ponto não anda, mas existe.
    expect(passoTraco(ultimo, a, a, 2, 96)).toEqual(p(100, 100));
  });

  it('salto acima do limite devolve null', () => {
    // 100 px de delta com ganho 1 passa do limite de 96 px (3 células).
    expect(passoTraco(p(0, 0), p(0, 0), p(100, 0), 1, 96)).toBeNull();
    // 96 px ainda vale: o limite é inclusivo.
    expect(passoTraco(p(0, 0), p(0, 0), p(96, 0), 1, 96)).toEqual(p(96, 0));
    // O delta diagonal conta o módulo, não cada eixo.
    expect(passoTraco(p(0, 0), p(0, 0), p(70, 70), 1, 96)).toBeNull();
  });

  it('o ganho de 2× conta no limite', () => {
    // 50 px de tela com ganho 2× pede 100 px de mundo: passa do teto de 96.
    expect(passoTraco(p(0, 0), p(0, 0), p(50, 0), 2, 96)).toBeNull();
    // 48 px com ganho 2× dá exatamente 96: no limite, ainda entra.
    expect(passoTraco(p(0, 0), p(0, 0), p(48, 0), 2, 96)).toEqual(p(96, 0));
    // O mesmo delta de 50 px com ganho 1× continua valendo.
    expect(passoTraco(p(0, 0), p(0, 0), p(50, 0), 1, 96)).toEqual(p(50, 0));
  });

  it('NaN e Infinity devolvem null', () => {
    const ok = p(1, 2);
    expect(passoTraco(p(Number.NaN, 0), ok, ok, 1, 96)).toBeNull();
    expect(passoTraco(p(0, Number.POSITIVE_INFINITY), ok, ok, 1, 96)).toBeNull();
    expect(passoTraco(ok, p(Number.NaN, 0), ok, 1, 96)).toBeNull();
    expect(passoTraco(ok, ok, p(0, Number.NEGATIVE_INFINITY), 1, 96)).toBeNull();
    expect(passoTraco(ok, ok, p(1, 1), Number.NaN, 96)).toBeNull();
    expect(passoTraco(ok, ok, p(1, 1), Number.POSITIVE_INFINITY, 96)).toBeNull();
    expect(passoTraco(ok, ok, p(1, 1), 1, Number.NaN)).toBeNull();
    // Um delta válido com todas as contas finitas continua entrando.
    expect(passoTraco(ok, p(0, 0), p(1, 1), 1, 96)).toEqual(p(2, 3));
  });
});
