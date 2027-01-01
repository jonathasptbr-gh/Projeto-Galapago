import { describe, expect, it } from 'vitest';
import { ALFA_BEIRA, BEIRA_LADO, JUNCO_LONGE, JUNCO_VAO, SEMENTE_BEIRA, alfaNoNivel, mipsDaBeira, texturaBeira } from '../src/grama_textura';
import { BEIRA_COLUNAS } from '../src/sim/mapa/beira_plantas';

/** FM2 — o junco macio: a beira desce aos poucos, a ponta é redonda e o cartão segue com vãos, de perto e de longe. */
const L = BEIRA_LADO, SEMENTES = [SEMENTE_BEIRA, 7, 42, 2026, 1, 2, 3];

describe('o junco macio', () => {
  it.each(SEMENTES)('semente %i: o alfa desce em volta da haste, de perto e nos desenhos de longe, e a ponta não é um bico', (semente) => {
    const t = texturaBeira(semente);
    for (const [d, w, nome] of [[t.dados, t.largura, 'perto'], ...t.juncoLonge.map((j, i) => [j, L, `longe ${i}`] as const)] as const) {
      const alfa = (x: number, y: number): number => d[(y * w + x) * 4 + 3] / 255, cheio = (x: number, y: number): boolean => alfa(x, y) > ALFA_BEIRA;
      let beiras = 0, pior = 0, fio = 0;
      for (let y = 1; y < L - 1; y++) for (let x = 2; x < L - 2; x++) {
        if (!cheio(x, y)) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) if (!cheio(x + dx, y + dy)) { beiras++; pior = Math.max(pior, alfa(x, y) - alfa(x + dx, y + dy)); }
        if (![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) => cheio(x + i, y + j) && cheio(x + i + 1, y + j) && cheio(x + i, y + j + 1) && cheio(x + i + 1, y + j + 1))) fio++;
      }
      expect(beiras, nome).toBeGreaterThan(300);
      expect(pior, nome).toBeLessThan(0.45);
      expect(fio, nome).toBeLessThan(6);
    }
  });

  it.each(SEMENTES)('semente %i: hastes soltas, nunca parede: o vão de sempre embaixo, e de longe cada haste no seu lugar', (semente) => {
    const t = texturaBeira(semente), niveis = mipsDaBeira(t), G = 128;
    // O que passa do corte entre dois níveis, como a GPU lê, numa linha de tela da metade de baixo.
    const linha = (lod: number, y: number): [number, number][] => {
      const a = Math.floor(lod), f = lod - a, out: [number, number][] = [];
      for (let x = 0, dentro = false; x < G; x++) {
        const u = (x + 0.5) / G / BEIRA_COLUNAS, v = (y + 0.5) / G;
        const cheio = alfaNoNivel(niveis[a], u, v) * (1 - f) + alfaNoNivel(niveis[a + 1], u, v) * f > ALFA_BEIRA;
        if (cheio && !dentro) out.push([x, x]); else if (cheio) out[out.length - 1][1] = x;
        dentro = cheio;
      }
      return out;
    };
    for (let y = 2; y < G / 2; y += 3) {
      const perto = linha(0, y);
      expect(perto.length).toBe(t.hastesJunco);
      for (let i = 1; i < perto.length; i++) expect(perto[i][0] - perto[i - 1][1] - 1).toBeGreaterThanOrEqual(JUNCO_VAO - 1);
      for (const [nivel, hastes] of [[1, JUNCO_LONGE[0].hastes], [2, JUNCO_LONGE[1].hastes]]) {
        const tem = linha(nivel, y);
        expect(tem.length, `nível ${nivel}, linha ${y}`).toBe(hastes);
        expect(tem.reduce((s, [a, b]) => s + b - a + 1, 0) / G, `nível ${nivel}, linha ${y}`).toBeLessThan(0.5);
      }
    }
  });

  it.each(SEMENTES)('semente %i: a haste é redonda: mais clara no meio que na beira, sem passar da cor da vizinha', (semente) => {
    const t = texturaBeira(semente), claro = (x: number, y: number): number => { const k = (y * t.largura + x) * 4; return t.dados[k] + t.dados[k + 1] + t.dados[k + 2]; };
    let soma = 0, n = 0;
    for (let y = 8; y < 60; y++) for (let x = 0, de = -1; x < L; x++) {
      const cheio = t.dados[(y * t.largura + x) * 4 + 3] > ALFA_BEIRA * 255;
      if (cheio && de < 0) de = x;
      if (!cheio && de >= 0) { soma += claro((de + x - 1) >> 1, y) / ((claro(de, y) + claro(x - 1, y)) / 2); n++; de = -1; }
    }
    expect(n).toBeGreaterThan(300);
    expect(soma / n).toBeGreaterThan(1.03);
    expect(soma / n).toBeLessThan(1.3);
  });

  it.each(SEMENTES)('semente %i: uma haste se destaca pouco da vizinha, de perto e em cada desenho de longe', (semente) => {
    const t = texturaBeira(semente);
    [[t.dados, t.largura] as const, ...t.juncoLonge.map((j) => [j, L] as const)].forEach(([d, w], i) => {
      let soma = 0;
      for (let y = 10; y < 60; y++) {
        const tom: number[] = [];
        for (let x = 0; x < L; x++) { const k = (y * w + x) * 4; if (d[k + 3] > ALFA_BEIRA * 255) tom.push(d[k] + d[k + 1] + d[k + 2]); }
        const media = tom.reduce((a, b) => a + b, 0) / tom.length;
        soma += Math.sqrt(tom.reduce((a, b) => a + (b - media) ** 2, 0) / tom.length) / media;
      }
      expect(soma / 50, `desenho ${i}`).toBeLessThan(0.07);
    });
  });

  // Nem toda semente sorteia o tufo: estas três têm.
  it.each([1, 3, 9])('semente %i: o tufo da flor é marrom, pequeno e fica no alto da haste', (semente) => {
    const { dados, largura } = texturaBeira(semente), ys: number[] = [];
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
      const k = (y * largura + x) * 4;
      if (dados[k + 3] > ALFA_BEIRA * 255 && dados[k] > dados[k + 1] * 1.05) ys.push(y);
    }
    expect(ys.length).toBeGreaterThan(20);
    expect(ys.length).toBeLessThan(60);
    expect(Math.min(...ys)).toBeGreaterThan(L * 0.4);
  });
});
