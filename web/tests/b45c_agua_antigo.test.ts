import { describe, expect, it } from 'vitest';
import { ESPUMA_BRANCA, ESTILO_RASTRO_AGUA, GANHO_RASTRO_AGUA, MODOS_RASTRO_AGUA, atualizarFluidezAgua,
  materialAguaRasa } from '../src/agua_relevo_view';
import { obstaculosDoModo, obstaculosNaAgua } from '../src/sim/agua_fluidez';

/**
 * B45c: o RASTRO NA ÁGUA volta ao ANTIGO (o de antes do R8, 0.1.106) como
 * padrão; R8 e B45 ficam no botão só para comparar.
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

describe('B45c — o rio de antes como padrão', () => {
  it('ANTIGO é o padrão, primeiro do botão, com o ganho fixo', () => {
    expect(ESTILO_RASTRO_AGUA.modo).toBe('antigo');
    expect(MODOS_RASTRO_AGUA[0]).toBe('antigo');
    expect(ESTILO_RASTRO_AGUA.ganho).toBe(GANHO_RASTRO_AGUA);
    const { u } = fragmento();
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [] });
    expect(u.uAguaR8.value).toMatchObject({ x: 0 });
  });

  it('a espuma do B45b (curva, cobertura e brilho) não vaza para o ANTIGO; o ANTIGO a deixa mais branca', () => {
    const { f } = fragmento();
    // A linha da espuma do fluxo da 0.1.106 vale fora do B45.
    expect(f).toContain(': espumaFluxo * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0));');
    expect(f).toMatch(/aguaEspumaLinha = max\(aguaEspumaLinha, rB45\s+\? \(1\.0 - pow/);
    // Brilho 1,3× só no B45; o branco (neutro na mesma luminância) só no ANTIGO.
    expect(f).toContain('if (uAguaR8.x > 1.5) corEspuma *= 1.30;');
    expect(f).toContain(`else if (uAguaR8.x < 0.5) {`);
    expect(f).toContain(`, ${ESPUMA_BRANCA.toFixed(2)})`);
    expect(ESPUMA_BRANCA).toBeGreaterThan(0);
    expect(ESPUMA_BRANCA).toBeLessThanOrEqual(1);
  });

  it('o laço dos obstáculos e dos epicentros do ANTIGO é o da 0.1.106', () => {
    const { f } = fragmento();
    // O círculo (x, z, raio) e o rastro A8c pela correnteza do fragmento.
    expect(f).toContain('vec3 o = vec3(uAguaObstSeg[k].xy, uAguaObstFlu[k].w);');
    expect(f).toContain('float compRastro = o.z * (1.5 + 4.0 * corre);');
    // Os epicentros fora do B45: deriva, abertura e espuma de antes.
    expect(f).toContain(': dirF * (vel * ');
    expect(f).toContain('(rB45 ? 0.75 : (andou ? 0.48 : 0.55))');
    // Sem os anéis do R8/B45 parado: a esteira não acende no ANTIGO.
    const { u } = fragmento();
    ESTILO_RASTRO_AGUA.modo = 'antigo';
    atualizarFluidezAgua({ chuva: 0, criatura: null, obstaculos: [], epicentros: [],
      esteira: { x: 1, z: 1, dirX: 1, dirZ: 0, forcaV: 0.9, velRel: 1, forcaAneis: 0.8, t0Aneis: 1,
        correnteX: 0, correnteZ: 0, olharX: 1, olharZ: 0 } });
    expect(u.uAguaCriaV2.value).toMatchObject({ x: 0, y: 0, z: 0, w: 0 });
  });

  it('a lista de obstáculos do ANTIGO é a da 0.1.106 (centro e quatro pontos da pegada)', () => {
    // Água só em x > 2: o tronco (raiz em 0, ponta em +X) toca pela cápsula, não pela raiz.
    const agua = (x: number): unknown => (x > 2 ? { nivel: 0 } : null);
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', giro: 0, x: 0, z: 0, escala: [1, 1, 1] };
    const so = obstaculosNaAgua([tronco], agua);
    expect(so).toHaveLength(1);
    expect(so[0].foraDoAntigo).toBe(true);
    expect(obstaculosDoModo(so, true)).toHaveLength(0);
    expect(obstaculosDoModo(so, false)).toHaveLength(1);
    // Pedra afundada demais: sem seção (fora do R8/B45), mas na lista antiga.
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [0.5, 0.5, 0.5], y: -3 };
    const funda = obstaculosNaAgua([pedra], () => ({ nivel: 0 }));
    expect(funda).toMatchObject([{ x: 0, z: 0, soAntigo: true }]);
    expect(obstaculosDoModo(funda, true)).toHaveLength(1);
    expect(obstaculosDoModo(funda, false)).toHaveLength(0);
    // Na água de verdade, a mesma pedra entra nas duas.
    const meia = obstaculosNaAgua([{ ...pedra, y: -0.1 }], () => ({ nivel: 0 }));
    expect(obstaculosDoModo(meia, true)).toHaveLength(1);
    expect(obstaculosDoModo(meia, false)).toHaveLength(1);
  });
});
