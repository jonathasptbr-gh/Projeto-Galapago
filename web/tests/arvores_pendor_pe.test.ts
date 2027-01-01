import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CURVA_FATOR } from '../src/sim/curva_arvore';
import { INCLINA_MAX, INCLINA_MIN } from '../src/sim/mapa/beira_mata';
import { ENTERRA_PE, PE_SEM_RAIZ, engrossarTroncosF1, peDaMalha } from '../src/sim/tronco_grosso';
import { malhasDeCaidos } from '../src/sim/caidos_malha';
import type { FloraAsset } from '../src/flora_detalhada';

/** L10 (B19–B21): a curva leve, o pé enterrado e o prato de raízes em 3D. */
const base = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const f1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const MALHAS = engrossarTroncosF1({ ...base.meshes, ...f1.meshes });

describe('as árvores da beira e o pé das grandes', () => {
  it('a árvore da beira pende (~4–12°), sem ficar reta nem "caindo"', () => {
    const grau = 180 / Math.PI;
    expect(INCLINA_MIN * CURVA_FATOR * grau).toBeGreaterThan(3.5);
    expect(INCLINA_MAX * CURVA_FATOR * grau).toBeLessThan(13);
  });

  it('o pé aberto das árvores grandes é medido na malha e desce metade dele no chão', () => {
    for (const nome of ['Troncos_Carvalho_0', 'Troncos_Castanheiro_1', 'Troncos_Macieira_0', 'Troncos_Mata_0', 'Troncos_Mata_1', 'Troncos_Salgueiro_0', 'Troncos_Pereira_0']) {
      const pe = peDaMalha(MALHAS[nome].v);
      // Tem pé aberto (a raiz no chão é bem mais larga que o tronco) e ele é baixo.
      expect(pe.altura, nome).toBeGreaterThan(0.3);
      expect(pe.altura, nome).toBeLessThan(1);
      expect(pe.raio, nome).toBeGreaterThan(0.5);
    }
    // Sem pé aberto: só um pouco (a base não flutua).
    expect(peDaMalha(MALHAS.Troncos_Conifera_0.v).altura).toBe(PE_SEM_RAIZ);
    // Ainda visível: enterra menos que o pé todo.
    expect(ENTERRA_PE).toBeGreaterThan(0.3);
    expect(ENTERRA_PE).toBeLessThan(0.8);
  });

  // R6: o arrancado antigo perdeu a terra (raízes nuas); o torrão ficou na recente, redesenhado (centro em y ≈ 0,44).
  it('o torrão da recente tem volume (grosso no meio, raízes e terra dos dois lados)', () => {
    const m = malhasDeCaidos().Troncos_caidos_recente_0;
    const v = m.v;
    // O miolo do prato (perto do eixo y ≈ 0,44, z ≈ 0): espessura em X.
    let xMin = Infinity, xMax = -Infinity;
    // A frente (−X) e o verso (+X) do prato, longe do tronco.
    let frente = 0, verso = 0, abaixo = 0;
    for (let i = 0; i < v.length; i += 3) {
      const [x, y, z] = [v[i], v[i + 1], v[i + 2]];
      if (Math.abs(y - 0.44) < 0.12 && Math.abs(z) < 0.15 && x < 0.3) {
        xMin = Math.min(xMin, x);
        xMax = Math.max(xMax, x);
      }
      if (x < 0.3 && Math.hypot(y - 0.44, z) > 0.3) {
        if (x < -0.04) frente++;
        if (x > 0.04) verso++;
      }
      if (x < -0.2 && y < 0.44) abaixo++;
    }
    expect(xMax - xMin).toBeGreaterThan(0.3);
    expect(frente).toBeGreaterThan(30);
    expect(verso).toBeGreaterThan(30);
    // Raízes e torrões saem da frente e descem para o chão.
    expect(abaixo).toBeGreaterThan(30);
  });
});
