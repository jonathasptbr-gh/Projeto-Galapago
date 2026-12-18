import { describe, expect, it } from 'vitest';
import {
  DOBRA_ALTURA,
  DOBRA_FORCA,
  DOBRA_RIGIDEZ,
  DOBRA_TETO,
  GLSL_DOBRA_ARVORE,
  PONTA_RAIO,
  dobraDaArvore,
  dobraNoPonto,
  forteDaArvore,
  pesoDaDobra,
  rigidezDaArvore,
} from '../src/sim/dobra_arvore';
import type { AmostraCampo } from '../src/sim/vento_arvores';
import { PENDULO_ATRASO_PONTA, PENDULO_EXPOENTE, balancoDaCortina, pesoNaCortina } from '../src/sim/pendulo';
import { PASSO_FRUTO, pontosDoFruto } from '../src/sim/frutos';

const dir = { x: 1, z: 0 };
// B50c: o termo da árvore sai da amostra do campo (sim/vento_arvores); sem a camada das folhas, salvo pedido.
interface Vento { tronco?: number; folhas?: number; pontas?: number; tempo?: number; rigidez?: number }
const vento = (o: Vento = {}): Parameters<typeof dobraDaArvore> => {
  const a: AmostraCampo = { tronco: { x: o.tronco ?? 0.25, z: 0 }, folhas: { x: o.folhas ?? 0, z: 0 }, cortina: 0.5, pontas: o.pontas ?? 0.08 };
  return [a, o.rigidez ?? 1, o.tempo ?? 2, 3, -4];
};

describe('B50 — a árvore dobra em parábola', () => {
  it('a base fica parada e o ponto mais alto vai mais longe, pela altura ao quadrado', () => {
    const a = dobraDaArvore(...vento());
    const pe = dobraNoPonto(a, 0, 0, dir);
    expect(Math.hypot(pe.x, pe.z)).toBe(0);
    expect(pe.y).toBeCloseTo(0, 12);
    let antes = 0;
    for (let h = 0.5; h <= 7; h += 0.5) {
      const d = Math.hypot(dobraNoPonto(a, h, 0, dir).x, dobraNoPonto(a, h, 0, dir).z);
      expect(d, `h ${h}`).toBeGreaterThan(antes);
      antes = d;
    }
    // Parábola: o dobro da altura anda 4× (abaixo do teto, no eixo).
    const x1 = dobraNoPonto(a, 1.5, 0, dir).x, x2 = dobraNoPonto(a, 3, 0, dir).x;
    expect(x2 / x1).toBeCloseTo(4, 6);
    expect(pesoDaDobra(DOBRA_ALTURA)).toBe(1);
    expect(pesoDaDobra(-1)).toBe(0);
  });

  it('a ponta do galho vai mais longe que o miolo na mesma altura, e com a fase atrasada', () => {
    const h = 4;
    let miolo = 0, ponta = 0, tMiolo = 0, tPonta = 0;
    for (let t = 0; t < 2 * Math.PI / 1.7; t += 0.005) {
      const a = dobraDaArvore(...vento({ tronco: 0, tempo: t }));
      const m = dobraNoPonto(a, h, 0.2, dir).x;
      const p = dobraNoPonto(a, h, PONTA_RAIO, dir).x;
      if (m > miolo) { miolo = m; tMiolo = t; }
      if (p > ponta) { ponta = p; tPonta = t; }
    }
    expect(ponta).toBeGreaterThan(miolo);
    // A ponta chega ao máximo depois do miolo (a onda corre para fora).
    expect(tPonta).toBeGreaterThan(tMiolo);
  });

  it('o tronco grosso dobra menos que o esguio', () => {
    const grosso = rigidezDaArvore(1.2, 0.9);
    const esguio = rigidezDaArvore(0.8, 1.2);
    expect(grosso).toBeLessThan(1);
    expect(esguio).toBeGreaterThan(1);
    expect(rigidezDaArvore(1, 1)).toBe(1);
    expect(rigidezDaArvore(10, 1)).toBe(DOBRA_RIGIDEZ[0]);
    expect(rigidezDaArvore(1, 10)).toBe(DOBRA_RIGIDEZ[1]);
    expect(rigidezDaArvore(0, 1)).toBe(1);
    const xg = dobraNoPonto(dobraDaArvore(...vento({ rigidez: grosso })), 5, 0, dir).x;
    const xe = dobraNoPonto(dobraDaArvore(...vento({ rigidez: esguio })), 5, 0, dir).x;
    expect(xg).toBeLessThan(xe);
  });

  it('a rajada entra e sai sem quina, e o ponto não estica (desce o arco) nem passa do teto', () => {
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
    // Descida do arco: ⅔ x² / h; o comprimento da parábola se conserva (1ª ordem).
    const a = dobraDaArvore(...vento());
    const p = dobraNoPonto(a, 4, 0, dir);
    expect(p.y).toBeCloseTo(-(2 / 3) * (p.x * p.x + p.z * p.z) / 4, 9);
    const forte = dobraDaArvore(...vento({ tronco: 3, folhas: 3, pontas: 1, rigidez: DOBRA_RIGIDEZ[1] }));
    const topo = dobraNoPonto(forte, 9, PONTA_RAIO, dir);
    expect(Math.hypot(topo.x, topo.z)).toBeLessThanOrEqual(DOBRA_TETO + 1e-9);
  });

  it('o shader tem o termo por árvore separado do vértice (o AC14 nº 1: lido do campo) e os mesmos números', () => {
    const termo = GLSL_DOBRA_ARVORE.slice(GLSL_DOBRA_ARVORE.indexOf('vec4 dobraDaArvoreK('), GLSL_DOBRA_ARVORE.indexOf('vec3 dobraNoMundo('));
    expect(termo).not.toMatch(/position|transformed|dP\b/);
    // B50c: o vértice não calcula mais o vento — só lê o campo.
    expect(termo).toContain('campoArvores(dBase.xz, dA, dB)');
    expect(termo).not.toMatch(/rajada|copaOnda|copaBrisa|soproCopa|exp\(/);
    expect(GLSL_DOBRA_ARVORE).toContain(`/ ${DOBRA_ALTURA.toFixed(4)};`);
    expect(GLSL_DOBRA_ARVORE).toContain(`if (dM > ${DOBRA_TETO.toFixed(4)})`);
    // O vértice só recebe o vec4 da árvore.
    expect(GLSL_DOBRA_ARVORE).toContain('vec3 dobraNoVertice(vec3 dP, float dAltura, vec4 dArv, mat3 dRot)');
  });
});

describe('B50 — o pêndulo das cortinas do salgueiro também é parábola', () => {
  it('preso no galho, a ponta solta, o meio a t^1,4 (B50c) e a fase atrasada até a ponta', () => {
    expect(pesoNaCortina(0, 3)).toBe(0);
    expect(pesoNaCortina(3, 3)).toBe(1);
    expect(pesoNaCortina(1.5, 3)).toBeCloseTo(0.5 ** PENDULO_EXPOENTE, 12);
    // B50c: o meio anda mais que na parábola (o balanço chega à ponta fina).
    expect(pesoNaCortina(1.5, 3)).toBeGreaterThan(0.25);
    expect(pesoNaCortina(9, 3)).toBe(1);
    expect(PENDULO_ATRASO_PONTA).toBeGreaterThan(0);
    // A ponta sobe o arco da parábola (⅔ x² / queda), sem esticar a mecha.
    const b = balancoDaCortina(3, 3, 0.6, 2, 0, 1, 1);
    expect(b.y).toBeCloseTo((2 / 3) * b.x * b.x / 3, 9);
    expect(Math.abs(b.x)).toBeGreaterThan(0);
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
