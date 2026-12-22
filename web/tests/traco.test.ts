import { describe, expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';
import { passoTraco } from '../src/sim/trajetoria';
import { type Vec2, v2 } from '../src/sim/vec';

const p = (x: number, y: number): Vec2 => v2(x, y);

/**
 * O passo do traço: delta acumulado, sem teto. O navegador entrega um ponto por
 * quadro; com o quadro lento, um arrasto rápido anda metros entre dois pontos,
 * e o traço tem de sair igual ao do mesmo arrasto devagar.
 */
describe('passo do traço — delta acumulado', () => {
  it('passo normal devolve último + (b - a) * ganho', () => {
    const ultimo = p(100, 100);
    const a = p(10, 10);
    const b = p(14, 13);
    expect(passoTraco(ultimo, a, b, 1)).toEqual(p(104, 103));
    expect(passoTraco(ultimo, a, b, 2)).toEqual(p(108, 106));
    // Sem delta (dedo parado) o ponto não anda, mas existe.
    expect(passoTraco(ultimo, a, a, 2)).toEqual(p(100, 100));
  });

  it('o mesmo arrasto dá o mesmo fim em qualquer velocidade e quadro', () => {
    for (let s = 1; s <= 200; s++) {
      const rng = new Rng(s);
      const fim = p(rng.range(-900, 900), rng.range(-900, 900)), ganho = rng.range(0.5, 6);
      for (const n of [1, 2, 4, 40]) {
        let ponto = p(50, 60);
        for (let i = 1; i <= n; i++) {
          const passo = passoTraco(ponto, p((fim.x * (i - 1)) / n, (fim.y * (i - 1)) / n), p((fim.x * i) / n, (fim.y * i) / n), ganho);
          expect(passo).not.toBeNull();
          ponto = passo!;
        }
        expect(ponto.x).toBeCloseTo(50 + fim.x * ganho, 6);
        expect(ponto.y).toBeCloseTo(60 + fim.y * ganho, 6);
      }
    }
  });

  it('NaN e Infinity devolvem null', () => {
    const ok = p(1, 2);
    expect(passoTraco(p(Number.NaN, 0), ok, ok, 1)).toBeNull();
    expect(passoTraco(p(0, Number.POSITIVE_INFINITY), ok, ok, 1)).toBeNull();
    expect(passoTraco(ok, p(Number.NaN, 0), ok, 1)).toBeNull();
    expect(passoTraco(ok, ok, p(0, Number.NEGATIVE_INFINITY), 1)).toBeNull();
    expect(passoTraco(ok, ok, p(1, 1), Number.NaN)).toBeNull();
    expect(passoTraco(ok, ok, p(1, 1), Number.POSITIVE_INFINITY)).toBeNull();
    // Um delta válido com todas as contas finitas continua entrando.
    expect(passoTraco(ok, p(0, 0), p(1, 1), 1)).toEqual(p(2, 3));
  });
});
