/**
 * Com a escala de render abaixo de 100% (pixel 1/3, Artístico) a cena é
 * desenhada num alvo menor que a tela. O ponto medido em px tem de encolher
 * junto, senão aparece maior na tela: vento visível, nuvem da cratera,
 * respingos, neve e folhas.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import calendarioJson from '../src/data/calendario.json';
import particulasJson from '../src/data/particulas.json';
import { Particulas } from '../src/particulas_view';
import type { EstadoClima } from '../src/sim/clima';
import { Tempo, type CalendarioConfig } from '../src/sim/tempo';

const MAIN = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const NEVE: EstadoClima = {
  nuvens: 1, precipitacao: 1, vento: 0.5, neblina: 0, temperatura: -8, tipo: 'neve', rotulo: 'neve', chuva: 0, neve: 0.9,
};

/** O `gl_PointSize` (px do alvo) da neve e das folhas com a escala dada. */
function tamanhos(escala: number): number[] {
  const cena = new THREE.Scene();
  const p = new Particulas(cena, particulasJson as never);
  const estado = new Tempo(calendarioJson as unknown as CalendarioConfig).estado();
  p.atualizar(1 / 60, estado, NEVE, new THREE.Vector3(), { x: 1, y: 0, forca: 0.5 }, new THREE.Color(1, 1, 1), escala);
  const px: number[] = [];
  cena.traverse((o) => {
    const mat = (o as THREE.Points).material as THREE.ShaderMaterial | undefined;
    if (!mat?.uniforms?.uTamanho) return;
    // A conta do shader é a refeita aqui.
    expect(mat.vertexShader).toContain('gl_PointSize = max(1.0, uTamanho * uEscala);');
    px.push(Math.max(1, mat.uniforms.uTamanho.value * mat.uniforms.uEscala.value));
  });
  return px;
}

describe('tamanho dos pontos com a escala de render', () => {
  beforeAll(() => {
    // Só a textura da folha usa canvas; sem contexto 2D ela fica em branco.
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('a neve e a folha ocupam a mesma parte da tela em qualquer escala', () => {
    const cheia = tamanhos(1);
    expect(cheia).toHaveLength(2);
    expect(Math.max(...cheia)).toBe(particulasJson.folhas.tamanho);
    for (const escala of [0.75, 0.5, 0.3533]) {
      tamanhos(escala).forEach((px, i) => expect(px / escala).toBeCloseTo(cheia[i], 6));
    }
  });

  it('o main mede os pontos pelo alvo da cena, não pelo buffer da tela', () => {
    expect(MAIN).not.toContain('getDrawingBufferSize');
    expect(MAIN).toMatch(/const alturaAlvo = pipeline\.getSize\(\)\.h;/);
    expect(MAIN).toMatch(/respingosAgua\.atualizar\(time, alturaAlvo,/);
    expect(MAIN).toMatch(/nuvemCratera\.atualizar\(time, refeitoPendente, alturaAlvo,/);
    expect(MAIN).toMatch(/const alvo = pipeline\.getSize\(\);\s+ventoVisivel\.atualizar\(alvo\.w, alvo\.h, alvo\.dpr \* \(pipeline\.scale \/ 100\),/);
    expect(MAIN).toMatch(/ceu\.luzCena,\s+pipeline\.scale \/ 100,/);
  });
});
