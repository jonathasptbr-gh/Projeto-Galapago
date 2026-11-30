import { describe, expect, it } from 'vitest';
import { ALTURA_JANELA, LARGURA_JANELA } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { construirGeometria, construirTextura, construirTexturaMar } from '../src/mapa_view';

const VERTICES = (LARGURA_JANELA + 1) * (ALTURA_JANELA + 1);
const TRIANGULOS = LARGURA_JANELA * ALTURA_JANELA * 2;
const LADO_TEXTURA = LARGURA_JANELA * 2;

describe('malha e textura da janela (F2)', () => {
  it('tem 81×81 vértices, 12.800 triângulos e alturas 0..3,2 sem NaN', () => {
    const janela = gerarJanela(0, 0);
    const geografia = construirGeometria(janela);
    const posicao = geografia.getAttribute('position');
    const uv = geografia.getAttribute('uv');
    const indice = geografia.getIndex();
    expect(posicao.count).toBe(VERTICES);
    expect(uv.count).toBe(VERTICES);
    expect(indice?.count).toBe(TRIANGULOS * 3);

    let menor = Infinity;
    let maior = -Infinity;
    for (let i = 0; i < posicao.count; i++) {
      const x = posicao.getX(i);
      const y = posicao.getY(i);
      const z = posicao.getZ(i);
      expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
      menor = Math.min(menor, y);
      maior = Math.max(maior, y);
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
    expect(menor).toBeGreaterThanOrEqual(0);
    expect(maior).toBeLessThanOrEqual(3.2 + 1e-6);
    expect(maior).toBeGreaterThan(0.4);
  });

  it('o mar tem terra transparente, água rasa/funda e espuma na costa', () => {
    const janela = gerarJanela(0, 0);
    const textura = construirTexturaMar(janela);
    expect(textura.image.width).toBe(LARGURA_JANELA);
    expect(textura.image.height).toBe(ALTURA_JANELA);
    const dados = textura.image.data as Uint8Array;
    let terra = 0;
    let mar = 0;
    let espuma = 0;
    const cores = new Set<string>();
    for (let i = 0; i < dados.length; i += 4) {
      if (dados[i + 3] === 0) {
        terra++;
        continue;
      }
      mar++;
      cores.add(`${dados[i]},${dados[i + 1]},${dados[i + 2]}`);
      if (dados[i] > 220 && dados[i + 1] > 235 && dados[i + 2] > 240) espuma++;
    }
    expect(terra).toBeGreaterThan(0);
    expect(mar).toBeGreaterThan(0);
    expect(espuma).toBeGreaterThan(0);
    expect(cores.size).toBeGreaterThan(1);
  });

  it('a textura é 160×160 RGBA, opaca e com mar e terra distintos', () => {
    const janela = gerarJanela(0, 0);
    const textura = construirTextura(janela);
    expect(textura.image.width).toBe(LADO_TEXTURA);
    expect(textura.image.height).toBe(LADO_TEXTURA);
    const dados = textura.image.data as Uint8Array;
    expect(dados).toHaveLength(LADO_TEXTURA * LADO_TEXTURA * 4);
    let mar = 0;
    let terra = 0;
    let alfaMin = 255;
    for (let i = 0; i < dados.length; i += 4) {
      alfaMin = Math.min(alfaMin, dados[i + 3]);
      if (dados[i] === 0x1d && dados[i + 1] === 0x4e && dados[i + 2] === 0x6b) mar++;
      else terra++;
    }
    expect(alfaMin).toBe(255);
    expect(mar).toBeGreaterThan(0);
    expect(terra).toBeGreaterThan(0);
  });
});
