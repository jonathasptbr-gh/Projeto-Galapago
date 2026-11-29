import { describe, expect, it } from 'vitest';
import {
  amostrar,
  comprimento,
  descontarInicio,
  limparAmontoados,
  pontoEm,
  simplificar,
} from '../src/sim/trajetoria';
import { type Vec2, v2 } from '../src/sim/vec';

const p = (x: number, y: number): Vec2 => v2(x, y);

describe('trajetória', () => {
  it('amostra pontos próximos e guarda o final', () => {
    const pontos = [p(0, 0), p(1, 0), p(5, 0), p(6, 0)];
    expect(amostrar(pontos, 3)).toEqual([p(0, 0), p(5, 0), p(6, 0)]);
    expect(amostrar([], 3)).toHaveLength(0);
  });

  it('mede o comprimento e anda sobre os segmentos', () => {
    const pontos = [p(0, 0), p(3, 0), p(3, 4)];
    expect(comprimento(pontos)).toBeCloseTo(7, 5);
    expect(pontoEm(pontos, 0)).toEqual(p(0, 0));
    expect(pontoEm(pontos, 1.5).x).toBeCloseTo(1.5, 5);
    expect(pontoEm(pontos, 5).y).toBeCloseTo(2, 5);
    expect(pontoEm(pontos, 99)).toEqual(p(3, 4));
    expect(pontoEm(pontos, -1)).toEqual(p(0, 0));
  });

  it('simplifica reta, preserva canto e ponta do bico', () => {
    const reta = Array.from({ length: 20 }, (_, i) => p(i * 10, 0));
    expect(simplificar(reta, 10)).toEqual([p(0, 0), p(190, 0)]);
    const canto = [p(0, 0), p(100, 0), p(100, 100)];
    const s = simplificar(canto, 10);
    expect(s).toHaveLength(3);
    expect(s[1]).toEqual(p(100, 0));
    const bico = [p(0, 0), p(90, 0), p(30, 0)];
    expect(simplificar(bico, 10)).toHaveLength(3);
  });

  it('desconta o vai-e-volta do começo', () => {
    const pontos = [p(0, 0), p(-12, 0), p(0, 0), p(30, 0), p(80, 0)];
    const d = descontarInicio(pontos, 44, 140);
    expect(d.length).toBeLessThan(pontos.length);
    expect(d[0]).toEqual(p(0, 0));
    expect(d[d.length - 1]).toEqual(p(80, 0));
    expect(d[1].x).toBeGreaterThan(44);
  });

  it('não mexe em reta nem em laço que termina no raio', () => {
    const reta = [p(0, 0), p(10, 0), p(20, 0), p(30, 0), p(40, 0)];
    expect(descontarInicio(reta, 44, 140)).toEqual(reta);
    const laco = [p(0, 0), p(-20, 0), p(0, 0)];
    expect(descontarInicio(laco, 44, 140)).toEqual(laco);
  });

  it('corta laço minúsculo e preserva bico/curva', () => {
    const laco = [p(0, 0), p(60, 0), p(80, 0), p(80, 30), p(60, 30), p(60, 0), p(120, 0)];
    expect(limparAmontoados(laco, 24, 100)).toEqual([p(0, 0), p(60, 0), p(120, 0)]);
    const bico = [p(0, 0), p(40, 0), p(40, 60), p(40, 0), p(100, 0)];
    expect(limparAmontoados(bico, 24, 100)).toEqual(bico);
    const curva = Array.from({ length: 30 }, (_, i) => {
      const a = (Math.PI * 0.5 * i) / 29;
      return p(Math.cos(a) * 80, Math.sin(a) * 80);
    });
    expect(limparAmontoados(curva, 24, 100)).toEqual(curva);
  });

  it('respeita o atalho bloqueado', () => {
    const laco = [p(0, 0), p(60, 0), p(80, 0), p(80, 30), p(60, 30), p(60, 0), p(120, 0)];
    expect(limparAmontoados(laco, 24, 100, () => false)).toEqual(laco);
  });
});
