/**
 * G3 do habitat — mundo sem borda, LONGE da origem (2026-12-04).
 *
 * A simulação e a geração usam números de 64 bits e hash inteiro: valem até o
 * limite de sanidade do save/URL (±2²⁰ células). O DESENHO não: as malhas
 * guardam a posição de MUNDO em Float32 (terreno, água, grama, flora, fogo), e
 * o erro de arredondamento cresce com a distância. Este teste mede esse erro e
 * fixa a faixa segura; a confirmação visual é no aparelho (link com `x`/`z`).
 */
import { describe, expect, it } from 'vitest';
import { LIMITE_COORDENADA } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { deslizarJanela } from '../src/sim/mapa/gerenciador';
import { fogoDaJanela } from '../src/sim/fogo_janela';

/** Maior erro (células) ao guardar `d + f` em Float32, f em passos de 1/64. */
function erroF32(d: number): number {
  let maior = 0;
  for (let k = 0; k < 64; k++) {
    const v = d + k / 64 + 1 / 128;
    maior = Math.max(maior, Math.abs(Math.fround(v) - v));
  }
  return maior;
}

/** Critério numérico, não substitui um teste visual no aparelho. */
const TOLERANCIA = 1 / 256;

describe('precisão do desenho longe da origem', () => {
  it('vértices Float32: preservam subcélulas até 65.536; não no limite do save', () => {
    expect(erroF32(2 ** 16)).toBeLessThanOrEqual(TOLERANCIA);
    expect(erroF32(2 ** 17)).toBeGreaterThan(TOLERANCIA);
    // Na potência negativa exata a ULP abaixo do limite ainda é menor.
    expect(erroF32(-(2 ** 18))).toBeGreaterThan(TOLERANCIA);
    expect(erroF32(LIMITE_COORDENADA)).toBeGreaterThan(TOLERANCIA * 8);
  });

  it('desloca a janela longe e preserva a coordenada mundial do corpo após o rebase', () => {
    let ox = 2 ** 19, oz = -(2 ** 19);
    const mundoX = ox + 58.25, mundoZ = oz + 40.5;
    for (let n = 0; n < 4; n++) {
      const deslocamento = deslizarJanela(ox, oz, mundoX + n * 16 - ox, mundoZ - oz, 24);
      expect(deslocamento.mudou).toBe(true);
      expect(deslocamento.dx).toBe(16);
      ox = deslocamento.origemX;
      oz = deslocamento.origemZ;
      expect(ox + (mundoX + n * 16 - ox)).toBe(mundoX + n * 16);
      expect(oz + (mundoZ - oz)).toBe(mundoZ);
    }
  });
});

describe('a simulação longe da origem', () => {
  for (const ox of [2 ** 17, 2 ** 19, -(2 ** 19) - 16 * 7]) {
    it(`janela em x=${ox}: mapa, vegetação e fogo gerados e iguais entre janelas vizinhas`, () => {
      const a = gerarJanela(ox, -ox, 42);
      const b = gerarJanela(ox + 16, -ox, 42);
      for (let z = 0; z < a.altura; z++) {
        for (let x = 16; x < a.largura; x++) {
          expect(b.biomas[z][x - 16]).toBe(a.biomas[z][x]);
          expect(b.alturas![z][x - 16]).toBe(a.alturas![z][x]);
        }
      }
      const va = gerarVegetacao(a, 42), vb = gerarVegetacao(b, 42);
      const chave = (t: { x: number; z: number }) => `${t.x},${t.z}`;
      const emB = new Set(vb.arvores.map(chave));
      const comuns = va.arvores.filter((t) => t.x >= ox + 18 && t.x < ox + 78);
      for (const t of comuns) expect(emB.has(chave(t))).toBe(true);
      const f = fogoDaJanela(a, va);
      const fVizinho = fogoDaJanela(b, vb);
      expect(f.origem).toEqual([ox, -ox]);
      for (let z = 0; z < a.altura; z++) {
        for (let x = 16; x < a.largura; x++) {
          const i = f.indice({ x, y: z });
          const j = fVizinho.indice({ x: x - 16, y: z });
          expect(f.carga.capim[i]).toBe(fVizinho.carga.capim[j]);
          expect(f.carga.arvore[i]).toBe(fVizinho.carga.arvore[j]);
        }
      }
    });
  }
});
