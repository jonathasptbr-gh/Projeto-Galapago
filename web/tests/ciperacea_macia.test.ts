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

  it.each(SEMENTES)('semente %i: de longe ela cobre quase o mesmo que de perto', (semente) => {
    const niveis = mipsDaBeira(texturaBeira(semente)), G = 128;
    const cobre = niveis.slice(0, 4).map((n) => {
      let c = 0;
      for (let i = 0; i < G * G; i++) if (alfaNoNivel(n, (CARTAO_CIPERACEA + ((i % G) + 0.5) / G) / BEIRA_COLUNAS, (Math.floor(i / G) + 0.5) / G) > ALFA_BEIRA) c++;
      return c / (G * G);
    });
    for (const c of cobre) expect(Math.abs(c / cobre[0] - 1)).toBeLessThan(0.12);
  });

  it.each(SEMENTES)('semente %i: folha verde-azulada, que não se confunde com o capim, e flor laranja no alto', (semente) => {
    const t = texturaBeira(semente);
    let folhas = 0, azuladas = 0, flores = 0, altas = 0;
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
      const k = (y * t.largura + CARTAO_CIPERACEA * L + x) * 4, [r, g, b, a] = t.dados.subarray(k, k + 4);
      if (a / 255 <= ALFA_BEIRA) continue;
      if (r > 1.4 * g) { flores++; if (y > L * 0.6) altas++; } else if (y < L * 0.5) { folhas++; if (b > 1.2 * r && g > r) azuladas++; }
    }
    expect(azuladas / folhas).toBeGreaterThan(0.95);
    expect(flores).toBeGreaterThan(300);
    expect(altas / flores).toBeGreaterThan(0.95);
  });
});
