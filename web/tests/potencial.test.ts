import { describe, expect, it } from 'vitest';
import { corDaMeta, custoDaRajada, deAcordoComATela, potencialDe, RAJADA } from '../src/sim/potencial';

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
    const cor = (fps: number, meta: number): string => corDaMeta({ fps, contradiz: null }, meta);
    expect([80, 70, 66, 65].map((f) => cor(f, 75))).toEqual(['verde', 'amarelo', 'amarelo', 'vermelho']);
    expect(cor(80, 90)).toBe('amarelo');
  });

  it('a rajada tira a parte fixa da conta', () => {
    // 35 ms fixos (envio, sincronização, relógio baixo) e 12 ms por quadro.
    expect(custoDaRajada(35 + 12, 35 + 12 * RAJADA)).toBeCloseTo(12);
    expect(custoDaRajada(20, 19)).toBe(0);
  });
});

describe('o potencial não contradiz a tela', () => {
  const sessenta = { media_ms: 1000 / 60.2, p95_ms: 16.8 };

  it('segurou 60: nunca sai abaixo de 60, e a medida é incerta, não vermelha', () => {
    // Medido no aparelho com a régua antiga (latência): 51,1 e 29,4 ms onde a tela segurou 60,2 fps.
    for (const gpu of [51.1, 29.4]) {
      const p = potencialDe([9], [gpu], sessenta)!;
      expect(p).toMatchObject({ contradiz: 'segurou', medido_fps: Math.round(10000 / gpu) / 10 });
      expect(p.fps).toBeGreaterThanOrEqual(60);
      expect(p.folga_pct).toBeGreaterThanOrEqual(0);
      expect(corDaMeta(p, 75)).toBe('incerto');
    }
    // Com folga medida, vale a medida.
    expect(potencialDe([5], [10], sessenta)).toMatchObject({ fps: 100, contradiz: null });
  });

  it('caiu de 60: nunca sai acima de 60, nem abaixo do que a tela mostrou', () => {
    const caiu = { media_ms: 26.7, p95_ms: 33.4 };
    const alto = potencialDe([15.5], [8], caiu)!;
    expect(alto).toMatchObject({ fps: 60, contradiz: 'caiu' });
    expect(corDaMeta(alto, 75)).toBe('vermelho');
    // MARGEM (37,5 fps na tela) e ENCOSTA (28,1): a régua antiga dizia 19,8 e 15,7.
    expect(potencialDe([15.5], [50.4], caiu)).toMatchObject({ fps: 37.5, contradiz: null });
    expect(potencialDe([20], [63.5], { media_ms: 35.6, p95_ms: 50 })).toMatchObject({ fps: 28.1, contradiz: null });
    // Os quadros vêm em degraus de 16,7 e 33,3: 30 na tela pode ser um quadro de 20 ms, e vale a medida.
    expect(potencialDe([15], [20], { media_ms: 33.3, p95_ms: 33.4 })).toMatchObject({ fps: 50, contradiz: null });
    // OUTONO ainda frio (54,9, p95 33,3) não segurou; na repetição (60,2), sim.
    expect(deAcordoComATela(100, { media_ms: 18.2, p95_ms: 33.3 })).toEqual({ fps: 60, contradiz: 'caiu' });
    expect(deAcordoComATela(20, { media_ms: 16.6, p95_ms: 16.7 }).contradiz).toBe('segurou');
    expect(deAcordoComATela(40, null)).toEqual({ fps: 40, contradiz: null });
  });
});
