/** A grade guardada da serra devolve sempre o que a regra daria, em qualquer ordem, mundo e quantidade; e a cerda só sai debaixo do urzal. */
import { describe, expect, it } from 'vitest';
import { GradeMemo } from '../src/sim/mapa/grade_memo';
import { serraEm } from '../src/sim/mapa/serra';
import { SOB_A_COPA, sobUrzeDaSerra, urzeDaCelula } from '../src/sim/urze';

const regra = (x: number, z: number, s: number): [number, number] => [3 * x - 2 * z + s, x * z + s];
const nova = (): { g: GradeMemo; contas: () => number } => {
  let n = 0;
  return { g: new GradeMemo(0.5, 2, (x, z, s, saida, o) => { n++; [saida[o], saida[o + 1]] = regra(x, z, s); }), contas: () => n };
};

const ler = (g: GradeMemo, i: number, k: number, s: number): number => g.doNo(0, i, k, s);

describe('GradeMemo', () => {
  it('cada nó tem o número da regra, dos dois lados do zero, e a segunda pergunta não refaz a conta', () => {
    const { g, contas } = nova();
    for (let volta = 0; volta < 2; volta++) {
      for (let k = -40; k <= 40; k += 5) for (let i = -40; i <= 40; i += 3) {
        const o = g.no(i, k, 7);
        expect([g.dados[o], g.dados[o + 1]]).toEqual(regra(i / 2, k / 2, 7));
      }
      expect(contas()).toBe(17 * 27);
    }
  });

  it('o campo do nó é o do bloco dele, também quando a pergunta troca de bloco', () => {
    const { g } = nova();
    for (const i of [0, 40, -3, 41, 1]) expect([g.doNo(0, i, 5, 7), g.doNo(1, 90 - i, 5, 7)]).toEqual([regra(i / 2, 2.5, 7)[0], regra(45 - i / 2, 2.5, 7)[1]]);
  });

  it('entre os nós vale a média dos quatro, também na emenda de dois blocos', () => {
    const { g } = nova();
    for (const [x, z] of [[1.1, 2.3], [7.9, 7.8], [-0.2, -0.3], [-8.1, 15.95]]) {
      expect(g.entre(0, x, z, 7)).toBeCloseTo(regra(x, z, 7)[0], 9);
      expect(g.entre(1, x, z, 7)).toBeCloseTo(regra(x, z, 7)[1], 9);
    }
  });

  it('outro mundo e a memória cheia não deixam número velho', () => {
    const { g } = nova();
    g.no(3, 4, 7);
    expect(ler(g, 3, 4, 8)).toBe(regra(1.5, 2, 8)[0]);
    const contas = nova();
    for (let b = 0; b <= 512; b++) contas.g.no(b * 16, 0, 7);
    expect(contas.contas()).toBe(513);
    expect(ler(contas.g, 0, 0, 7)).toBe(7);
    // Esvaziou ao encher: o primeiro bloco foi refeito.
    expect(contas.contas()).toBe(514);
  });

  it('a regra pode perguntar à própria grade no meio da conta', () => {
    const g: GradeMemo = new GradeMemo(1, 1, (x, _z, s, saida, o) => { saida[o] = x <= 0 ? 1 : 1 + ler(g, x - 1, 0, s); });
    expect(ler(g, 40, 0, 7)).toBe(41);
  });
});

describe('debaixo do urzal', () => {
  it.each([42, 7, 1234])('semente %i: só conta a touceira do tapete, dentro do raio dela; fora da serra, nada', (s) => {
    const sob = sobUrzeDaSerra(s, SOB_A_COPA), pe = sobUrzeDaSerra(s);
    let dentro = 0, campo = 0, ultima = { x: 0, z: 0 };
    for (let z = -240; z < 240; z += 5) for (let x = -240; x < 240; x += 5) {
      const u = urzeDaCelula(x, z, 'montanha', s);
      if (serraEm(x + 0.5, z + 0.5, s) === 0 && serraEm(x + 4.5, z + 0.5, s) === 0 && serraEm(x - 3.5, z + 0.5, s) === 0) { if (u) { campo++; expect(sob(u.x, u.z)).toBe(false); } continue; }
      if (!u?.tapete || serraEm(u.x, u.z, s) <= 0.5) continue;
      dentro++;
      ultima = u;
      expect(sob(u.x, u.z) && pe(u.x, u.z)).toBe(true);
      expect(sob(u.x + 0.48 * u.escala, u.z)).toBe(true);
    }
    // A touceira que o plano recusa não esconde nada.
    expect(sobUrzeDaSerra(s, SOB_A_COPA, () => false)(ultima.x, ultima.z)).toBe(false);
    expect(dentro).toBeGreaterThan(20);
    expect(campo).toBeGreaterThan(5);
  });
});
