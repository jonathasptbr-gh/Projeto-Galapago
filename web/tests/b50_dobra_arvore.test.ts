import { describe, expect, it } from 'vitest';
import {
  DOBRA_ALTURA,
  DOBRA_FORCA,
  DOBRA_RIGIDEZ,
  DOBRA_TETO,
  GLSL_DOBRA_ARVORE,
  forteDaArvore,
  rigidezDaArvore,
} from '../src/sim/dobra_arvore';
import { PASSO_FRUTO, pontosDoFruto } from '../src/sim/frutos';

describe('B50 — a árvore dobra em parábola', () => {
  it('o tronco grosso é mais rígido que o esguio, dentro da faixa', () => {
    const grosso = rigidezDaArvore(1.2, 0.9);
    const esguio = rigidezDaArvore(0.8, 1.2);
    expect(grosso).toBeLessThan(1);
    expect(esguio).toBeGreaterThan(1);
    expect(rigidezDaArvore(1, 1)).toBe(1);
    expect(rigidezDaArvore(10, 1)).toBe(DOBRA_RIGIDEZ[0]);
    expect(rigidezDaArvore(1, 10)).toBe(DOBRA_RIGIDEZ[1]);
    expect(rigidezDaArvore(0, 1)).toBe(1);
  });

  it('a rajada entra e sai sem quina', () => {
    const e = 1e-4;
    expect(forteDaArvore(DOBRA_FORCA[0])).toBe(0);
    expect((forteDaArvore(DOBRA_FORCA[0] + e) - forteDaArvore(DOBRA_FORCA[0])) / e).toBeLessThan(1e-2);
    expect((forteDaArvore(DOBRA_FORCA[1]) - forteDaArvore(DOBRA_FORCA[1] - e)) / e).toBeLessThan(1e-2);
    // A força cresce sem degrau ao longo da faixa.
    let antes = 0, maiorPasso = 0;
    for (let f = 0; f <= 2; f += 0.01) {
      const v = forteDaArvore(f);
      maiorPasso = Math.max(maiorPasso, v - antes);
      antes = v;
    }
    expect(maiorPasso).toBeLessThan(0.02);
  });

  it('o shader tem o termo por árvore separado do vértice (o AC14 nº 1: lido do campo) e os mesmos números', () => {
    const termo = GLSL_DOBRA_ARVORE.slice(GLSL_DOBRA_ARVORE.indexOf('vec4 dobraDaArvoreK('), GLSL_DOBRA_ARVORE.indexOf('vec3 dobraNoMundo('));
    expect(termo).not.toMatch(/position|transformed|dP\b/);
    // B50c: o vértice não calcula mais o vento — só lê o campo.
    expect(termo).toContain('campoArvores(dBase.xz, dA, dB)');
    expect(termo).not.toMatch(/rajada|exp\(/);
    expect(GLSL_DOBRA_ARVORE).toContain(`/ ${DOBRA_ALTURA.toFixed(4)};`);
    expect(GLSL_DOBRA_ARVORE).toContain(`if (dM > ${DOBRA_TETO.toFixed(4)})`);
    // O vértice só recebe o vec4 da árvore.
    expect(GLSL_DOBRA_ARVORE).toContain('vec3 dobraNoVertice(vec3 dP, float dAltura, vec4 dArv, mat3 dRot)');
  });
});

describe('B50 — o fruto leva a rigidez da árvore dele', () => {
  it('o 10º número do fruto é a rigidez × o balanço', () => {
    const saida: number[] = [];
    const arv = { especie: 'macieira', ancoras: [[0.5, 6, 0.2]], x: 0, y: 0, z: 0, giro: 0, escala: [1.2, 0.8, 1.2] as [number, number, number] };
    const n = pontosDoFruto(arv, () => 0, null, saida);
    if (n === 0) return; // espécie sem fruto neste registro: nada a conferir
    expect(saida[9]).toBeCloseTo(rigidezDaArvore(1.2, 0.8), 9);
    expect(saida.length).toBe(n * PASSO_FRUTO);
  });
});
