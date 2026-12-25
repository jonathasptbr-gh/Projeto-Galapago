import { describe, expect, it } from 'vitest';
import { corDaMeta, custoDaRajada, deAcordoComATela, emPares, potencialDe, fracaoRefeita, gpuNaFracao, lerRegimes, RAJADA, resumirRegime, type RegimeCpu } from '../src/sim/potencial';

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
    const cor = (fps: number, meta: number): string => corDaMeta({ fps, contradiz: null, gpu_ms: 10 }, meta);
    expect([80, 70, 66, 65].map((f) => cor(f, 75))).toEqual(['verde', 'amarelo', 'amarelo', 'vermelho']);
    expect(cor(80, 90)).toBe('amarelo');
  });

  it('a rajada tira a parte fixa da conta', () => {
    // 35 ms fixos (envio, sincronização, relógio baixo) e 12 ms por quadro.
    expect(custoDaRajada(35 + 12, 35 + 12 * RAJADA)).toBeCloseTo(12);
    expect(custoDaRajada(20, 19)).toBe(0);
    // Rajada zerada não é GPU de graça: fica sem medida, e sem cor.
    const p = potencialDe([5], [0, 0, 1])!;
    expect(p.gpu_ms).toBeNull();
    expect(corDaMeta(p, 75)).toBe('incerto');
    // A ordem enviesa 12 contra 18: aos pares, o meio.
    expect(emPares([12, 18, 12, 18, 9])).toEqual([15, 15]);
  });
});

describe('a sombra na rajada', () => {
  it('conta só os passes entre os dois instantes', () => {
    expect(fracaoRefeita({ passes: 100, refeitas: 90 }, { passes: 200, refeitas: 130 })).toBe(0.4);
    expect(fracaoRefeita({ passes: 100, refeitas: 90 }, { passes: 100, refeitas: 90 })).toBeNull();
  });

  it('a GPU sai na fração do jogo, sem arredondar, com a ordem enviesada e ruído', () => {
    // 12 ms por quadro, 8 por redesenho; a longa depois mede 3 a mais; ruído de ±0,2.
    const amostras = Array.from({ length: 16 }, (_, i) => ({ comSombra: i % 4 >= 2, ms: 12 + (i % 4 >= 2 ? 8 : 0) + (i % 2 ? 1.5 : -1.5) + 0.2 * Math.sin(i * 7) }));
    for (const f of [0, 0.05, 0.45, 0.57, 0.94, 1]) {
      const g = gpuNaFracao(amostras, f), p = potencialDe([1], g.serie)!;
      expect(Math.abs(p.gpu_ms! - (12 + 8 * f)), String(f)).toBeLessThan(0.3);
      expect(g.redesenho_ms).toBeCloseTo(8, 0);
    }
    // Sem sombra do sol, só as rajadas sem ela.
    expect(gpuNaFracao(amostras, null)).toMatchObject({ redesenho_ms: null, serie: { length: 4 } });
    expect(gpuNaFracao([], 0.5).serie).toEqual([]);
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
    // No limite (16,9 ms), a medida concorda: sem folga, e vermelho.
    const limite = potencialDe([9], [16.9], sessenta)!;
    expect(limite.contradiz).toBeNull();
    expect(corDaMeta(limite, 75)).toBe('vermelho');
    // Um engasgo de 400 ms num lugar que segura 60 não é queda.
    expect(potencialDe([5], [10.5], { media_ms: 18.1, p95_ms: 16.7 })).toMatchObject({ fps: 95.2, contradiz: null });
    // Com folga medida, vale a medida.
    expect(potencialDe([5], [10], sessenta)).toMatchObject({ fps: 100, contradiz: null });
  });

  it('caiu de 60: nunca sai acima de 60, nem abaixo do que a tela mostrou', () => {
    const caiu = { media_ms: 26.7, p95_ms: 33.4 };
    const alto = potencialDe([15.5], [8], caiu)!;
    expect(alto).toMatchObject({ fps: 60, contradiz: 'caiu' });
    expect(corDaMeta(alto, 75)).toBe('vermelho');
    // MARGEM (37,5 fps na tela) e ENCOSTA (28,1): a régua antiga dizia 19,8 e 15,7.
    expect(potencialDe([15.5], [50.4], caiu)).toMatchObject({ fps: 37.5, contradiz: 'abaixo' });
    expect(potencialDe([20], [63.5], { media_ms: 35.6, p95_ms: 50 })).toMatchObject({ fps: 28.1, contradiz: 'abaixo' });
    // Os quadros vêm em degraus de 16,7 e 33,3: 30 na tela pode ser um quadro de 20 ms, e vale a medida.
    expect(potencialDe([15], [20], { media_ms: 33.3, p95_ms: 33.4 })).toMatchObject({ fps: 50, contradiz: null });
    // OUTONO ainda frio (54,9, p95 33,3) não segurou; na repetição (60,2), sim.
    expect(deAcordoComATela(100, { media_ms: 18.2, p95_ms: 33.3 })).toEqual({ fps: 60, contradiz: 'caiu' });
    expect(deAcordoComATela(20, { media_ms: 16.6, p95_ms: 16.7 }).contradiz).toBe('segurou');
    expect(deAcordoComATela(40, null)).toEqual({ fps: 40, contradiz: null });
  });
});

describe('a CPU do desenho', () => {
  /** `n` desenhos em que a etapa `e` leva `ms` e as outras 1. */
  const serie = (n: number, e: number, ms: number): number[] => Array.from({ length: n * 8 }, (_, i) => (i % 8 === e ? ms : 1));

  it('as etapas somam a média, e a mediana não segue o quadro que engasgou', () => {
    const r = resumirRegime([...serie(4, 4, 4), ...serie(1, 4, 104)])!;
    expect(r).toMatchObject({ desenhos: 5, ms: 11, media_ms: 31 });
    expect(r.etapas).toEqual({ espelho: 1, matrizes: 1, cortes: 1, percurso: 1, sombra: 24, cena: 1, agua: 1, pos: 1 });
    expect(resumirRegime([])).toBeNull();
  });

  it('separa o relógio (no ritmo contra sem pausa) do que o GL soma ao JS', () => {
    const de = (ms: number): RegimeCpu | null => resumirRegime(serie(3, 5, ms - 7));
    expect(lerRegimes({ no_ritmo: de(20), seguidos: de(10), vazio_no_ritmo: de(16), vazio_seguidos: de(8) }))
      .toEqual({ relogio_x: 2, relogio_js_x: 2, gl_seguidos_ms: 2, gl_no_ritmo_ms: 4 });
    expect(lerRegimes({ no_ritmo: de(20), seguidos: null, vazio_no_ritmo: null, vazio_seguidos: null }))
      .toEqual({ relogio_x: null, relogio_js_x: null, gl_seguidos_ms: null, gl_no_ritmo_ms: null });
  });
});
