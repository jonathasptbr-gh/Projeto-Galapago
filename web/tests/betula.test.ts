import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import floraJson from '../public/data/flora.json';
import floraF1 from '../public/data/flora_f1.json';
import { CLARO, aplicarCascaBetula } from '../src/casca_betula';
import type { ChaoUniforms } from '../src/chao_view';
import { atualizarFolhagem, criarFolhagem } from '../src/folhagem_view';
import { copaDaMalha, criarMateriaisFlora } from '../src/flora_detalhada';
import { criarOclusao } from '../src/oclusao_view';
import { paletaDaEstacao, type PaletaFolhagem } from '../src/sim/folhagem';
import { folhagemDaMalha, paletaDaEspecie } from '../src/sim/folhas_especie';
import { compilar } from './apoio/shader';

/** R21 — a bétula: tronco de uma cor com o desenho no shader, e a copa que amarela no outono. */

type Malhas = Record<string, { v: number[]; c: string[] }>;
const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const menorCanal = (hex: string): number => Math.min(...[1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)));

describe('o tronco da bétula', () => {
  const malhas = { ...(floraJson as unknown as { meshes: Malhas }).meshes, ...(floraF1 as unknown as { meshes: Malhas }).meshes };

  it('o fuste tem a mesma cor em toda a altura: nenhum segmento de outra cor', () => {
    const { v, c } = malhas.Troncos_Betula_0;
    const porAltura = new Map<number, Set<string>>();
    for (let t = 0; t < c.length; t += 3) {
      const ys = [0, 1, 2].map((k) => v[(t + k) * 3 + 1]), r = Math.max(...[0, 1, 2].map((k) => Math.hypot(v[(t + k) * 3], v[(t + k) * 3 + 2])));
      // Os lados do fuste: triângulo em pé, junto do eixo.
      if (r > 0.42 || Math.max(...ys) - Math.min(...ys) < 0.8 || menorCanal(c[t]) < CLARO[0]) continue;
      const k = Math.round(Math.min(...ys));
      porAltura.set(k, (porAltura.get(k) ?? new Set()).add(c[t]));
    }
    expect(porAltura.size).toBeGreaterThan(8);
    const todas = new Set([...porAltura.values()].flatMap((s) => [...s]));
    for (const c of todas) expect(menorCanal(c)).toBeGreaterThan(CLARO[1]);
    expect(todas.size).toBeLessThanOrEqual(6); // uma por lado do tronco
  });

  it('nenhuma outra árvore tem casca clara a ponto de ganhar o desenho', () => {
    for (const [nome, m] of Object.entries(malhas)) {
      if (!nome.startsWith('Troncos_') || nome.startsWith('Troncos_Betula')) continue;
      for (const c of new Set(m.c)) expect(menorCanal(c), nome).toBeLessThan(CLARO[0]);
    }
  });
});

describe('a bétula cortada', () => {
  it('o desenho da casca sai do lugar que o vértice tinha de pé; a de pé e a caída do mapa, da posição', () => {
    const vertice = (qual: 'emPe' | 'caida' | 'cortada'): string => { const mat = new THREE.MeshLambertMaterial(); aplicarCascaBetula(mat, qual); return compilar(mat).vertexShader; };
    expect(vertice('cortada')).toMatch(/attribute vec3 aCasca;[^]*vCascaPos = aCasca;/);
    expect(vertice('emPe')).toContain('vCascaPos = position;');
    expect(vertice('caida')).toContain('vCascaPos = position.yxz;');
    expect(vertice('emPe') + vertice('caida')).not.toContain('aCasca');
  });
});

describe('a copa da bétula no outono', () => {
  /** Quanto a cor é verde-amarela e não vermelha: o verde perto do vermelho, o azul longe. */
  const amarela = ([r, g, b]: readonly number[]): boolean => g / r > 0.7 && b < 0.35;

  it('amarela no outono; nas outras estações é a de todas', () => {
    const betula = folhagemDaMalha('Folhas_Betula_0');
    const em = (e: number): PaletaFolhagem => paletaDaEspecie(folhagemJson, betula, (c) => paletaDaEstacao(c, e));
    const outono = em(2);
    expect(amarela(outono.cor_a) && amarela(outono.cor_b)).toBe(true);
    expect(amarela(paletaDaEstacao(folhagemJson, 2).cor_b)).toBe(false);
    for (const e of [0, 1, 3]) expect(em(e).cor_a).toEqual(paletaDaEstacao(folhagemJson, e).cor_a);
  });

  it('cada copa de bétula lê a cor dela no mesmo programa da copa comum', () => {
    const folhagem = criarFolhagem(folhagemJson);
    const m = criarMateriaisFlora({
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
      folhagem, oclusao: criarOclusao(camera3dJson), chao: {} as ChaoUniforms,
    });
    atualizarFolhagem(folhagem, 2, null, 0, 0, new THREE.Vector3(0, 1, 0), new THREE.Color(1, 1, 1));
    const b = copaDaMalha(m, 'Folhas_Betula_0'), c = copaDaMalha(m, 'Folhas_Cerejeira_0');
    for (const [betula, comum] of [[b.t3, c.t3], [b.deitadaT3, c.deitadaT3]]) {
      expect(betula.customProgramCacheKey()).toBe(comum.customProgramCacheKey());
      const cor = (mat: THREE.Material): number[] => (compilar(mat).uniforms.uCopaB.value as THREE.Vector3).toArray();
      expect(amarela(cor(betula))).toBe(true);
      expect(amarela(cor(comum))).toBe(false);
      expect(compilar(betula).uniforms.uQuedaT3.value).toBe(folhagem.uQuedaT3.value);
    }
  });
});
