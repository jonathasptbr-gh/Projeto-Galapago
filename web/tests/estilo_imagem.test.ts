import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEITURA_FUNDO, LEITURA_PADRAO, fragmentoDoAlvoPequeno } from '../src/estilo_imagem';
import { DEGRAUS_PIXEL, afimDeTresPontos, alturaEmDegrau, anguloEmDegrau, travarNaGrade } from '../src/sim/imagem';

describe('câmera em degraus do ARTÍSTICO', () => {
  it('posição travada cai no texel de baixo e o resto fica entre 0 e 1', () => {
    const g = travarNaGrade(10.3, 0.25);
    expect(g.indice).toBe(41);
    expect(g.travada).toBeCloseTo(10.25, 9);
    expect(g.resto).toBeCloseTo(0.2, 9);
    const n = travarNaGrade(-0.1, 0.25);
    expect(n.indice).toBe(-1);
    expect(n.resto).toBeCloseTo(0.6, 9);
  });

  it('giro em degraus com histerese: não troca de degrau num tremor em volta da fronteira', () => {
    const passo = DEGRAUS_PIXEL.giro;
    expect(anguloEmDegrau(0.3 * passo, null, passo)).toBe(0);
    expect(anguloEmDegrau(0.6 * passo, null, passo)).toBeCloseTo(passo, 12);
    // Já no degrau 0: 0,6 e 0,74 do degrau ainda ficam nele; 0,8 troca.
    expect(anguloEmDegrau(0.6 * passo, 0, passo)).toBe(0);
    expect(anguloEmDegrau(0.74 * passo, 0, passo)).toBe(0);
    expect(anguloEmDegrau(0.8 * passo, 0, passo)).toBeCloseTo(passo, 12);
    // Atravessando ±π: a diferença é a curta.
    const q = Math.round(Math.PI / passo) * passo;
    expect(anguloEmDegrau(-Math.PI + 0.001, q, passo)).toBe(q);
    // Num giro contínuo, cada degrau dura vários quadros.
    let atual: number | null = null;
    let trocas = 0;
    for (let i = 0; i <= 300; i++) {
      const v = anguloEmDegrau(i * 0.01 * passo * 10, atual, passo);
      if (atual !== null && v !== atual) trocas++;
      atual = v;
    }
    // 0 → 30 degraus em 300 quadros: 30 trocas, uma a cada 10 quadros.
    expect(trocas).toBe(30);
  });

  it('altura da vista em degraus: sempre cobre a tela e não troca à toa', () => {
    const r = DEGRAUS_PIXEL.zoom;
    for (const h of [8, 9.3, 12, 18.75, 25]) {
      const q = alturaEmDegrau(h, null);
      expect(q).toBeGreaterThanOrEqual(h);
      expect(q).toBeLessThan(h * r + 1e-9);
    }
    const q = alturaEmDegrau(18.75, null);
    expect(alturaEmDegrau(q / 1.1, q)).toBe(q);
    expect(alturaEmDegrau(q * 1.0001, q)).toBeGreaterThan(q);
  });

  it('afim de três pontos: recupera rotação, escala e deslocamento', () => {
    const M = { a: 2 * Math.cos(0.1), b: -2 * Math.sin(0.1), c: 3 * Math.sin(0.1), d: 3 * Math.cos(0.1), tx: 5, ty: -7 };
    const ap = (p: [number, number]): [number, number] => [M.a * p[0] + M.b * p[1] + M.tx, M.c * p[0] + M.d * p[1] + M.ty];
    const de: [number, number][] = [[0.5, 0.5], [0.7, 0.45], [0.48, 0.9]];
    const af = afimDeTresPontos(de, de.map(ap))!;
    for (const k of ['a', 'b', 'c', 'd', 'tx', 'ty'] as const) expect(af[k]).toBeCloseTo(M[k], 9);
    expect(afimDeTresPontos([[0, 0], [1, 1], [2, 2]], de)).toBeNull();
  });

  it('o trecho do passe final que a pintura troca continua no render.ts', () => {
    const fonte = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
    expect(fonte.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(fonte.split('varying vec2 vUv;').length - 1).toBeGreaterThanOrEqual(1);
    const base = `varying vec2 vUv;\nvoid main(){ ${LEITURA_FUNDO} ${LEITURA_PADRAO} }`;
    const f = fragmentoDoAlvoPequeno(base, 'cor(texelCont)');
    expect(f).toContain('uniform vec4 uPixM;');
    expect(f).not.toContain('fxaa(');
  });
});
