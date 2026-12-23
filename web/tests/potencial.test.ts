import { describe, expect, it } from 'vitest';
import { corDaMeta, potencialDe } from '../src/sim/potencial';

describe('FPS potencial', () => {
  it('é o do lado que demora mais, com a folga contra os 60', () => {
    expect(potencialDe([5, 5, 5], [10, 10, 10])).toMatchObject({ gargalo: 'GPU', fps: 100, folga_pct: 40, cpu_ms: 5, gpu_ms: 10 });
    expect(potencialDe([20, 20], [10])).toMatchObject({ gargalo: 'CPU', fps: 50, folga_pct: -20 });
  });

  it('os 5% piores quadros vêm de qualquer dos dois lados', () => {
    const cpu = Array.from({ length: 100 }, (_, i) => (i < 90 ? 5 : 40));
    expect(potencialDe(cpu, [10, 10])).toMatchObject({ fps: 100, fps_5pc: 25 });
  });

  it('sem amostra da GPU vale a CPU, e sem quadro não há medida', () => {
    expect(potencialDe([8], [])).toMatchObject({ gpu_ms: null, gargalo: 'CPU', fps: 125 });
    expect(potencialDe([], [10])).toBeNull();
  });

  it('as cores seguem a meta do lugar', () => {
    expect([80, 70, 66, 65].map((f) => corDaMeta(f, 75))).toEqual(['verde', 'amarelo', 'amarelo', 'vermelho']);
    expect(corDaMeta(80, 90)).toBe('amarelo');
  });
});
