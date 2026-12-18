import { describe, expect, it } from 'vitest';
import { ESTILO_RASTRO_AGUA, atualizarFluidezAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { obstaculosDoModo, obstaculosNaAgua, type ObstaculoAgua } from '../src/sim/agua_fluidez';
import { ALTURA_PEDRA, contornoAntigoEm, secaoPedra, type Capsula } from '../src/sim/agua_esteira';

/**
 * AG1: a espuma e o anel de contorno do RASTRO NA ÁGUA (o ANTIGO, fixo) seguem
 * a SEÇÃO do objeto na linha d'água — o raio (ou a cápsula) onde a superfície
 * corta o objeto — e não mais o círculo do raio todo no pé dele.
 */
function fragmento(): { f: string; u: Record<string, { value: unknown }> } {
  const mat = materialAguaRasa(undefined, { contorno: true });
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>\n' +
      'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
  };
  mat.onBeforeCompile(shader as never, undefined as never);
  return { f: shader.fragmentShader, u: shader.uniforms };
}

type V4 = { x: number; y: number; z: number; w: number };
const lago = (nivel: number) => (): unknown => ({ nivel });

describe('AG1 — o contorno na linha d\'água real', () => {
  it('esfera afundando: o raio da seção é √(R² − h²) e o contorno sai nele, não no raio máximo', () => {
    // A pedra é a metade de cima de um elipsoide com o centro na base; com a
    // altura igual ao raio, a meia esfera: a conta é a da esfera cortada.
    const R = 0.5;
    const bola: Capsula = { ax: 0, az: 0, bx: 0, bz: 0, r: R };
    for (const h of [0, 0.1, 0.25, 0.4, 0.48]) {
      const s = secaoPedra(bola, 0, R, h)!;
      const rs = Math.sqrt(R * R - h * h);
      expect(s.cap.r).toBeCloseTo(rs, 10);
      // A linha de contato está na seção; no raio máximo ela some quando a seção encolhe.
      expect(contornoAntigoEm(rs, 0, s.cap, s.forca).contato).toBeCloseTo(1, 10);
      if (R - rs > 0.1) expect(contornoAntigoEm(R, 0, s.cap, s.forca).contato).toBeLessThan(0.02);
    }
    // Funda, os anéis encolhem junto com a força (a parte de fora).
    const raso = secaoPedra(bola, 0, R, 0.1)!, fundo = secaoPedra(bola, 0, R, 0.45)!;
    expect(contornoAntigoEm(raso.cap.r + 0.1, 0, raso.cap, raso.forca).aneis)
      .toBeGreaterThan(contornoAntigoEm(fundo.cap.r + 0.1, 0, fundo.cap, fundo.forca).aneis);
  });

  it('a pedra no chunk manda a seção ao shader: círculo menor e a força no tamanho da direção (sem uniform nova)', () => {
    const { u } = fragmento();
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 3, z: -2, escala: [s, s, s], giro: 0 };
    const [inteira] = obstaculosNaAgua([{ ...pedra, y: 0.01 }], lago(0));
    const [meia] = obstaculosNaAgua([{ ...pedra, y: -0.75 * H }], lago(0));
    expect(meia.cap!.r).toBeCloseTo(inteira.cap!.r * Math.sqrt(1 - 0.75 ** 2), 6);
    expect(ESTILO_RASTRO_AGUA.modo).toBe('antigo');
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosDoModo([inteira, meia], true) });
    const seg = u.uAguaObstSeg.value as V4[], fl = u.uAguaObstFlu.value as V4[];
    expect(u.uAguaObstN.value).toBe(2);
    // O ANTIGO lia o círculo (x, z, raio do pé); agora lê a cápsula da seção.
    expect(fl[1].w).toBeCloseTo(meia.cap!.r, 10);
    expect(fl[1].w).toBeLessThan(0.7 * inteira.cap!.r);
    expect(seg[1]).toMatchObject({ x: meia.cap!.ax, y: meia.cap!.az, z: meia.cap!.bx, w: meia.cap!.bz });
    expect(Math.hypot(fl[0].x, fl[0].y)).toBeCloseTo(1, 6);
    expect(Math.hypot(fl[1].x, fl[1].y)).toBeCloseTo(meia.forca!, 6);
  });

  it('submersa: sem espuma de contorno; funda demais, nem na lista', () => {
    const s = 0.5, H = ALTURA_PEDRA * s;
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [s, s, s], giro: 0 };
    // O topo 2 cm abaixo da lâmina: o objeto existe (o B45 tem a fervura), o ANTIGO não desenha.
    const raso = obstaculosNaAgua([{ ...pedra, y: -H - 0.02 }], lago(0));
    expect(raso).toHaveLength(1);
    expect(raso[0].fervura).toBeGreaterThan(0);
    expect(obstaculosDoModo(raso, true)).toEqual([]);
    expect(obstaculosNaAgua([{ ...pedra, y: -H - 2 }], lago(0))).toEqual([]);
    const { u } = fragmento();
    atualizarFluidezAgua({ chuva: 0, criatura: null, epicentros: [], obstaculos: obstaculosDoModo(raso, true) });
    expect(u.uAguaObstN.value).toBe(0);
    // Só encostando (o topo 1 cm acima): contorno pequeno e fraco.
    const [encosta] = obstaculosNaAgua([{ ...pedra, y: -H + 0.01 }], lago(0));
    expect(encosta.cap!.r).toBeLessThan(0.25 * encosta.raio);
    expect(encosta.forca!).toBeLessThan(0.2);
  });

  it('tronco inclinado: o contorno só no trecho que cruza a água; a raiz em terra e a ponta afundada ficam sem', () => {
    // Raiz em (0, 0) com a base 0,3 acima da água, 3,7 u para +X descendo 0,35 rad.
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', giro: 0, x: 0, z: 0, escala: [1, 1, 1], y: 0.3, inclina: [0.35, 1, 0] };
    const agua = (x: number): unknown => (x > 1 ? { nivel: 0 } : null);
    const [o] = obstaculosNaAgua([tronco], agua) as ObstaculoAgua[];
    const c = o.cap!;
    const L = 3.7 * Math.cos(0.35), tg = Math.tan(0.35);
    // O fundo toca a água em 0,3/tg (0,82); o topo (0,3 + 2·0,28) afunda em 0,86/tg (2,36), antes da ponta (3,48).
    expect(0.86 / tg).toBeLessThan(L);
    expect(c.ax).toBeGreaterThan(0.3 / tg);
    expect(c.bx).toBeLessThan(0.86 / tg);
    expect(c.ax).toBeLessThan(c.bx);
    // O ponto do obstáculo (a escolha dos mais perto) é o meio da seção, não a raiz.
    expect(o.x).toBeCloseTo((c.ax + c.bx) / 2, 10);
    // Na raiz não há contato; ao lado da seção, há.
    expect(contornoAntigoEm(0, 0.28, c, o.forca ?? 1).contato).toBeLessThan(1e-6);
    expect(contornoAntigoEm((c.ax + c.bx) / 2, c.r, c, o.forca ?? 1).contato).toBeCloseTo(1, 10);
    // Ponte (todo acima da água): nada.
    expect(obstaculosNaAgua([{ ...tronco, y: 1.5, inclina: [0.03, 1, 0] }], agua)).toEqual([]);
  });

  it('shader: o laço do ANTIGO lê a cápsula e a força; o desenho (contato, anéis, almofada, rastro) é o do B45c', () => {
    const { f } = fragmento();
    const i = f.indexOf('// ANTIGO (AG1)');
    expect(i).toBeGreaterThan(0);
    const laco = f.slice(i, f.indexOf('aguaEspumaLinha = max(aguaEspumaLinha, rB45', i));
    expect(laco).toContain('float forcaO = min(length(uAguaObstFlu[k].xy), 1.0);');
    expect(laco).toContain('float d0 = length(pq) - rO;');
    expect(laco).toContain('float contato = exp(-(d0 / 0.05) * (d0 / 0.05));');
    expect(laco).toContain('aguaAneisContato(d, uAguaTempo, 1.6, 0.9) * 0.45');
    expect(laco).not.toContain('vec3 o = vec3(');
  });
});
