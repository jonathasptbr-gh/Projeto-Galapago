import { describe, expect, it } from 'vitest';
import { ESPUMA_BRANCA, materialAguaRasa } from '../src/agua_relevo_view';
import { obstaculosDoModo, obstaculosNaAgua } from '../src/sim/agua_fluidez';

/**
 * B45c: o RASTRO NA ÁGUA é o ANTIGO (o de antes do R8, 0.1.106), fixo e sem
 * botão; o R8 e o B45 saíram do shader e da CPU.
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
  it('só o ANTIGO: sem os ramos, as funções e os uniforms do R8/B45', () => {
    const { f, u } = fragmento();
    for (const fora of ['uAguaR8', 'uAguaCriaV', 'uAguaCriaFlu', 'rB45', 'aguaEsteiraV', 'aguaObstaculoB45', 'aguaFervuraB45', 'AGUA_R8_B45']) {
      expect(f).not.toContain(fora);
    }
    for (const fora of ['uAguaR8', 'uAguaCriaV', 'uAguaCriaV2', 'uAguaCriaFlu']) expect(u).not.toHaveProperty(fora);
  });

  it('a espuma do ANTIGO: a cobertura da 0.1.106, mais branca, sem a curva nem o brilho do B45b', () => {
    const { f } = fragmento();
    expect(f).toContain('aguaEspumaLinha = max(aguaEspumaLinha, espumaFluxo * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0));');
    expect(f).not.toContain('pow(1.0 - clamp(espumaFluxo');
    expect(f).not.toContain('corEspuma *= 1.30');
    expect(f).toContain(`, ${ESPUMA_BRANCA.toFixed(2)})`);
    expect(ESPUMA_BRANCA).toBeGreaterThan(0);
    expect(ESPUMA_BRANCA).toBeLessThanOrEqual(1);
  });

  it('o laço dos obstáculos e dos epicentros do ANTIGO é o da 0.1.106', () => {
    const { f } = fragmento();
    // O círculo (x, z, raio) e o rastro A8c pela correnteza do fragmento.
    expect(f).toContain('vec3 o = vec3(uAguaObstSeg[k].xy, uAguaObstFlu[k].w);');
    expect(f).toContain('float compRastro = o.z * (1.5 + 4.0 * corre);');
    // Os epicentros: deriva, abertura e espuma de antes.
    expect(f).toContain('vec2 deriva = dirF * (vel * ');
    expect(f).toContain('float espumaRastro = onda * (andou ? 0.48 : 0.55) * quebra;');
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
