import { describe, expect, it } from 'vitest';
import { ALFA_BEIRA, BEIRA_LADO, SEMENTE_BEIRA, alfaNoNivel, mipsDaBeira, texturaBeira } from '../src/grama_textura';
import { BEIRA_COLUNAS, CARTAO_CIPERACEA } from '../src/sim/mapa/beira_plantas';

/** FM2 — a ciperácea macia: o contorno desce aos poucos, a planta não some de longe e a cor é a dela. */
const L = BEIRA_LADO, SEMENTES = [SEMENTE_BEIRA, 7, 42, 2026];

describe('a ciperácea macia', () => {
  it.each(SEMENTES)('semente %i: o alfa desce em volta da silhueta, sem degrau de ligar e desligar', (semente) => {
    const t = texturaBeira(semente), alfa = (x: number, y: number): number => t.dados[(y * t.largura + CARTAO_CIPERACEA * L + x) * 4 + 3] / 255;
    let beiras = 0, pior = 0;
    for (let y = 1; y < L - 1; y++) for (let x = 2; x < L - 2; x++) {
      if (alfa(x, y) <= ALFA_BEIRA) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const fora = alfa(x + dx, y + dy);
        if (fora > ALFA_BEIRA) continue;
        beiras++;
        pior = Math.max(pior, alfa(x, y) - fora);
      }
    }
    expect(beiras).toBeGreaterThan(300);
    expect(pior).toBeLessThan(0.45);
  });

  it.each(SEMENTES)('semente %i: folha, haste e flor acabam redondas, sem bico nem fio de um texel', (semente) => {
    const t = texturaBeira(semente);
    const cheio = (x: number, y: number): boolean => t.dados[(y * t.largura + CARTAO_CIPERACEA * L + x) * 4 + 3] / 255 > ALFA_BEIRA;
    // Bico ou fio é o que não cabe em nenhum quadrado de 2 × 2 da planta: uns 10 no encontro das folhas, de 40 em diante com ponta aguda.
    let fio = 0;
    for (let y = 1; y < L - 1; y++) for (let x = 1; x < L - 1; x++) {
      if (cheio(x, y) && ![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) =>
        cheio(x + i, y + j) && cheio(x + i + 1, y + j) && cheio(x + i, y + j + 1) && cheio(x + i + 1, y + j + 1))) fio++;
    }
    expect(fio).toBeLessThan(25);
  });

  it.each([...SEMENTES, 1, 2, 3, 4, 5, 6])('semente %i: de longe a haste segue inteira até a flor, e a planta cobre o de perto', (semente) => {
    const niveis = mipsDaBeira(texturaBeira(semente)), G = 128;
    const area = [0, 0.8, 1, 1.6, 2].map((lod) => {
      // O que passa do corte entre dois níveis, como a GPU lê; e o que dele se alcança a partir do pé.
      const a = Math.floor(lod), f = lod - a, planta = new Uint8Array(G * G), fila: number[] = [];
      let total = 0;
      for (let i = 0; i < G * G; i++) {
        const u = (CARTAO_CIPERACEA + ((i % G) + 0.5) / G) / BEIRA_COLUNAS, v = (Math.floor(i / G) + 0.5) / G;
        if (alfaNoNivel(niveis[a], u, v) * (1 - f) + alfaNoNivel(niveis[a + 1], u, v) * f <= ALFA_BEIRA) continue;
        planta[i] = 1; total++;
        if (i < G) { planta[i] = 2; fila.push(i); }
      }
      while (fila.length) {
        const i = fila.pop()!, x = i % G;
        for (const k of [i - G, i + G, x ? i - 1 : -1, x < G - 1 ? i + 1 : -1]) if (planta[k] === 1) { planta[k] = 2; fila.push(k); }
      }
      let alto = 0, solta = 0;
      for (let i = Math.floor(G * 0.62) * G; i < G * G; i++) if (planta[i]) { alto++; if (planta[i] === 1) solta++; }
      expect(alto, `lod ${lod}`).toBeGreaterThan(200);
      expect(solta / alto, `lod ${lod}`).toBeLessThan(0.1);
      return total;
    });
    for (const c of area) expect(Math.abs(c / area[0] - 1)).toBeLessThan(0.2);
  });

  it.each(SEMENTES)('semente %i: folha verde-azulada, que não se confunde com o capim, e flor laranja no alto', (semente) => {
    const t = texturaBeira(semente);
    let folhas = 0, azuladas = 0, flores = 0, altas = 0, alto = 0;
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
      const k = (y * t.largura + CARTAO_CIPERACEA * L + x) * 4, [r, g, b, a] = t.dados.subarray(k, k + 4);
      if (a / 255 <= ALFA_BEIRA) continue;
      if (y > L * 0.55) alto++;
      if (r > 1.4 * g) { flores++; if (y > L * 0.6) altas++; } else if (y < L * 0.5) { folhas++; if (b > 1.2 * r && g > r) azuladas++; }
    }
    expect(azuladas / folhas).toBeGreaterThan(0.95);
    expect(flores).toBeGreaterThan(300);
    expect(altas / flores).toBeGreaterThan(0.95);
    // A flor não cobre a haste nem a bráctea: cada pincelada pinta só o lugar dela.
    expect(flores / alto).toBeLessThan(0.46);
  });
});
