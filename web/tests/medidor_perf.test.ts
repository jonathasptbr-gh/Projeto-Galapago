import { describe, expect, it } from 'vitest';
import { perfPedido, resumirQuadros } from '../src/medidor_perf';

describe('medidor de desempenho (?perf=1, RV-D)', () => {
  it('FPS médio e 1% pior de uma janela de intervalos', () => {
    // 99 quadros de 20 ms e um de 100 ms: média 20,8 ms; 1% pior = o de 100 ms.
    const v = [...Array(99).fill(20), 100];
    const r = resumirQuadros(v);
    expect(r).not.toBeNull();
    expect(r!.quadros).toBe(100);
    expect(r!.msMedio).toBeCloseTo(20.8, 5);
    expect(r!.fpsMedio).toBeCloseTo(1000 / 20.8, 5);
    expect(r!.fps1Pior).toBeCloseTo(10, 5);
    expect(r!.msMax).toBe(100);
    expect(resumirQuadros([])).toBeNull();
  });

  it('o 1% pior usa ao menos um quadro e arredonda o 1%', () => {
    expect(resumirQuadros([10, 30])!.fps1Pior).toBeCloseTo(1000 / 30, 5);
    const v = [...Array(198).fill(10), 50, 70];
    expect(resumirQuadros(v)!.fps1Pior).toBeCloseTo(1000 / 60, 5);
  });

  it('?perf=1 liga e guarda, ?perf=0 desliga e apaga, sem parâmetro vale o guardado', () => {
    const guardado = new Map<string, string>();
    const ler = (k: string): string | null => guardado.get(k) ?? null;
    const gravar = (k: string, v: string | null): void => {
      if (v === null) guardado.delete(k);
      else guardado.set(k, v);
    };
    expect(perfPedido('', ler, gravar)).toBe(false);
    expect(perfPedido('?perf=1', ler, gravar)).toBe(true);
    expect(perfPedido('?semente=7', ler, gravar)).toBe(true);
    expect(perfPedido('?perf=0', ler, gravar)).toBe(false);
    expect(perfPedido('', ler, gravar)).toBe(false);
  });
});
