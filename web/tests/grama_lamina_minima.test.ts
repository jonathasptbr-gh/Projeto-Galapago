import { describe, expect, it } from 'vitest';
import {
  ATRIBUTO_LADO,
  VERTICES_LAMINA,
  geometriaCerdas,
  indiceDasCerdas,
  trocarPontaDasCerdas,
} from '../src/grama_view';
import { OTIM } from '../src/otim';
import { LAMINAS_CERDA } from '../src/sim/grama_caixas';

// AC3: a espessura mínima da lâmina. O shader não roda aqui; o que se prova é a
// geometria: sem a chave, os triângulos que rasterizam são os de antes (3 por
// lâmina, a ponta num vértice só), e a troca do índice é no lugar.
describe('AC3: espessura mínima da lâmina (geometria das cerdas)', () => {
  const triangulos = (idx: ArrayLike<number>, pos: ArrayLike<number>): string[] => {
    const out: string[] = [];
    for (let k = 0; k < idx.length; k += 3) {
      const t = [idx[k], idx[k + 1], idx[k + 2]];
      if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; // degenerado
      out.push(t.map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]].map((x) => x.toFixed(6)).join(',')).join('|'));
    }
    return out;
  };

  it('desligada: 3 triângulos por lâmina, os de antes (meio→ponta num vértice só)', () => {
    const geo = geometriaCerdas(0.07);
    const pos = geo.getAttribute('position').array;
    const sem = indiceDasCerdas(false);
    expect(triangulos(sem, pos)).toHaveLength(3 * LAMINAS_CERDA);
    // O 2º vértice da ponta nunca é lido sem a chave.
    for (let i = 0; i < LAMINAS_CERDA; i++) expect(sem).not.toContain(i * VERTICES_LAMINA + 5);
    // As duas pontas estão no mesmo ponto: a imagem sem a chave é a de antes.
    for (let i = 0; i < LAMINAS_CERDA; i++) {
      const a = i * VERTICES_LAMINA + 4;
      expect([pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]]).toEqual([pos[a * 3 + 3], pos[a * 3 + 4], pos[a * 3 + 5]]);
    }
  });

  it('ligada: um 4º triângulo por lâmina, até a 2ª ponta; mesmo comprimento de índice', () => {
    const com = indiceDasCerdas(true);
    expect(com).toHaveLength(indiceDasCerdas(false).length);
    for (let i = 0; i < LAMINAS_CERDA; i++) expect(com).toContain(i * VERTICES_LAMINA + 5);
  });

  it('o meio-lado é o mesmo nos dois vértices de cada linha e a ponta tem largura ~0', () => {
    const geo = geometriaCerdas(0.07);
    const lado = geo.getAttribute(ATRIBUTO_LADO).array;
    const pos = geo.getAttribute('position').array;
    for (let i = 0; i < LAMINAS_CERDA; i++) {
      for (const linha of [0, 2, 4]) {
        const e = i * VERTICES_LAMINA + linha;
        const d = e + 1;
        expect([lado[e * 3], lado[e * 3 + 2]]).toEqual([lado[d * 3], lado[d * 3 + 2]]);
        if (linha < 4) {
          // A metade da distância entre os dois vértices da linha.
          expect(lado[d * 3]).toBeCloseTo((pos[d * 3] - pos[e * 3]) / 2, 6);
          expect(lado[d * 3 + 2]).toBeCloseTo((pos[d * 3 + 2] - pos[e * 3 + 2]) / 2, 6);
        } else {
          expect(Math.hypot(lado[e * 3], lado[e * 3 + 2])).toBeLessThan(1e-3);
        }
      }
    }
  });

  it('a troca muda o índice no lugar (o mesmo atributo, versão nova) e só quando precisa', () => {
    const antes = OTIM.laminaMinima;
    try {
      OTIM.laminaMinima = true;
      const geo = geometriaCerdas(0.07);
      const indice = geo.index!;
      expect(Array.from(indice.array)).toEqual(indiceDasCerdas(true));
      const v0 = indice.version;
      trocarPontaDasCerdas(geo, true);
      expect(indice.version).toBe(v0);
      trocarPontaDasCerdas(geo, false);
      expect(geo.index).toBe(indice);
      expect(Array.from(indice.array)).toEqual(indiceDasCerdas(false));
      expect(indice.version).toBeGreaterThan(v0);
    } finally {
      OTIM.laminaMinima = antes;
    }
  });
});
