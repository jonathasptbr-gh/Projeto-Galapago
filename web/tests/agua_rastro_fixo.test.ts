import { describe, expect, it } from 'vitest';
import { ESPUMA_BRANCA, materialAguaRasa } from '../src/agua_relevo_view';
import { obstaculosNaAgua, obstaculosNoCorte } from '../src/sim/agua_fluidez';
import { LACO_OBSTACULOS, LACO_RASTRO } from '../src/agua_correnteza';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

/** O rastro na água é um só, fixo: o que saiu (R8, B45, ANTIGO, CONTORNO) não volta ao shader. */
function fragmento(): { f: string; u: Record<string, { value: unknown }> } {
  const shader = compilar(materialAguaRasa(), FONTE_MINIMO_AGUA);
  return { f: shader.fragmentShader, u: shader.uniforms };
}

describe('o rastro na água, fixo', () => {
  it('sem os ramos, as funções e os uniforms dos rastros que saíram', () => {
    const { f, u } = fragmento();
    for (const fora of ['uAguaR8', 'uAguaCriaV', 'uAguaCriaFlu', 'rB45', 'aguaEsteiraV', 'aguaObstaculoB45', 'aguaFervuraB45', 'AGUA_R8_B45', 'ANTIGO', 'compRastro', 'abertura']) {
      expect(f).not.toContain(fora);
    }
    for (const fora of ['uAguaR8', 'uAguaCriaV', 'uAguaCriaV2', 'uAguaCriaFlu']) expect(u).not.toHaveProperty(fora);
  });

  it('a cobertura da espuma: branca, sem a curva nem o brilho de antes', () => {
    const { f } = fragmento();
    expect(f).toContain('aguaEspumaLinha = max(aguaEspumaLinha, espumaFluxo * clamp(uAguaEspumaForca * 2.0, 0.0, 1.0));');
    expect(f).not.toContain('pow(1.0 - clamp(espumaFluxo');
    expect(f).not.toContain('corEspuma *= 1.30');
    expect(f).toContain(`, ${ESPUMA_BRANCA.toFixed(2)})`);
    expect(ESPUMA_BRANCA).toBeGreaterThan(0);
    expect(ESPUMA_BRANCA).toBeLessThanOrEqual(1);
  });

  it('os dois laços entram uma vez, e nenhum `smoothstep` tem a borda de cima menor que a de baixo (indefinido em GLSL)', () => {
    const { f } = fragmento();
    expect(f.split(LACO_OBSTACULOS)).toHaveLength(2);
    expect(f.split(LACO_RASTRO)).toHaveLength(2);
    expect(f).not.toMatch(/smoothstep\(0\.0, -/);
  });

  it('a lista: quem a água corta, mesmo com a raiz em terra', () => {
    // Água só em x > 2: o tronco (raiz em 0, ponta em +X) toca pela cápsula, não pela raiz.
    const agua = (x: number): unknown => (x > 2 ? { nivel: 0 } : null);
    const tronco = { tipo: 'tronco_caido', malha: 'Troncos_caidos', giro: 0, x: 0, z: 0, escala: [1, 1, 1] };
    const so = obstaculosNaAgua([tronco], agua);
    expect(so).toHaveLength(1);
    expect(obstaculosNoCorte(so)).toHaveLength(1);
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [0.5, 0.5, 0.5], y: -3 };
    expect(obstaculosNoCorte(obstaculosNaAgua([pedra], () => ({ nivel: 0 })))).toHaveLength(0);
    const meia = obstaculosNaAgua([{ ...pedra, y: -0.1 }], () => ({ nivel: 0 }));
    expect(obstaculosNoCorte(meia)).toHaveLength(1);
  });
});
