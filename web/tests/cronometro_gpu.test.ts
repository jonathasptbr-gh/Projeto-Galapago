import { describe, expect, it } from 'vitest';
import { CronometroGpu } from '../src/cronometro_gpu';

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

  it('entrega cada quadro completo, com os trechos de cada passe somados', () => {
    const { gl } = glFalso(true);
    const c = CronometroGpu.criar(gl)!;
    const lidos: number[][] = [];
    c.aoQuadro = (...ms) => lidos.push(ms);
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
    // 2 trechos de cena por quadro (antes e depois da sombra), 1 ms cada: sombra, cena, meio, final.
    expect(lidos).toEqual([[1, 2, 1, 1], [1, 2, 1, 1]]);
  });

  it('quadro com GPU_DISJOINT é jogado fora', () => {
    const f = glFalso(true);
    const c = CronometroGpu.criar(f.gl)!;
    let lidos = 0;
    c.aoQuadro = () => { lidos++; };
    c.trocar('final');
    c.fechar();
    f.disjunto(true);
    c.coletar();
    f.disjunto(false);
    c.coletar();
    expect(lidos).toBe(0);
  });
});
