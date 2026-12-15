import { describe, expect, it } from 'vitest';
import { perfPedido, resumirQuadros } from '../src/medidor_perf';
import { CronometroGpu, mediaGpuMs } from '../src/cronometro_gpu';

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

  it('p95 e p99 do quadro, a mesma conta do painel debug=1', () => {
    // 1..100 ms: p95 = 95, p99 = 99 (posto ceil(p·n/100)).
    const v = Array.from({ length: 100 }, (_, i) => 100 - i);
    const r = resumirQuadros(v)!;
    expect(r.msP95).toBe(95);
    expect(r.msP99).toBe(99);
    expect(r.msMax).toBe(100);
    expect(resumirQuadros([7])!.msP99).toBe(7);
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

describe('tempo de GPU por passe (EXT_disjoint_timer_query_webgl2)', () => {
  /** GL de mentira: cada consulta "leva" 1 ms por passe aberto e fica pronta no `coletar` seguinte. */
  function glFalso(temExt: boolean) {
    const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
    let disjunto = false;
    let ativa: object | null = null;
    const prontas = new Set<object>();
    const gl = {
      QUERY_RESULT_AVAILABLE: 0x8867,
      QUERY_RESULT: 0x8866,
      getExtension: (n: string) => (temExt && n === 'EXT_disjoint_timer_query_webgl2' ? ext : null),
      createQuery: () => ({}),
      beginQuery: (_t: number, q: object) => {
        if (ativa) throw new Error('consulta aninhada');
        ativa = q;
      },
      endQuery: () => {
        prontas.add(ativa!);
        ativa = null;
      },
      getParameter: (p: number) => (p === ext.GPU_DISJOINT_EXT ? disjunto : 0),
      getQueryParameter: (q: object, p: number) => (p === gl.QUERY_RESULT_AVAILABLE ? prontas.has(q) : 1e6),
    };
    return { gl: gl as unknown as WebGL2RenderingContext, disjunto: (v: boolean) => { disjunto = v; } };
  }

  it('sem a extensão, não existe', () => {
    expect(CronometroGpu.criar(glFalso(false).gl)).toBeNull();
  });

  it('soma os trechos de cada passe e divide pelos quadros completos', () => {
    const { gl } = glFalso(true);
    const c = CronometroGpu.criar(gl)!;
    for (let q = 0; q < 2; q++) {
      c.coletar();
      c.trocar('cena');
      expect(c.medindo).toBe(true);
      c.trocar('sombra');
      c.trocar('cena');
      c.trocar('meio');
      c.trocar('final');
      c.fechar();
      expect(c.medindo).toBe(false);
    }
    c.coletar();
    // 2 trechos de cena por quadro (antes e depois da sombra), 1 ms cada.
    expect(c.media()).toEqual({ sombra: 1, cena: 2, meio: 1, final: 1 });
    c.zerar();
    expect(c.media()).toBeNull();
  });

  it('quadro com GPU_DISJOINT é jogado fora', () => {
    const f = glFalso(true);
    const c = CronometroGpu.criar(f.gl)!;
    c.trocar('final');
    c.fechar();
    f.disjunto(true);
    c.coletar();
    expect(c.media()).toBeNull();
  });

  it('média em ms', () => {
    expect(mediaGpuMs({ sombra: 4e6, cena: 8e6, meio: 0, final: 2e6 }, 2)).toEqual({ sombra: 2, cena: 4, meio: 0, final: 1 });
    expect(mediaGpuMs({ sombra: 1, cena: 1, meio: 1, final: 1 }, 0)).toBeNull();
  });
});
