/**
 * L15 (B28): a samambaia abre na passagem do animal em grupos de frondes que
 * giram INTEIROS pela base — sem a "lupa" da dobra por vértice do L13.
 * Prova a malha em grupos (várias samambaias), o atributo, o texto do shader e
 * o giro na passagem (o da folha larga também).
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { comFrondes, criarMateriaisFlora } from '../src/flora_detalhada';
import { atributoFronde, criarUniformesPassagem, FORMAS_FLORA } from '../src/flora_vento';
import {
  FRONDE_GIRO,
  FRONDE_GRUPOS,
} from '../src/sim/fronde';
import floraEstilo from '../public/data/flora_estilo.json';
import floraJson from '../public/data/flora.json';
import { abrirLugar } from '../src/sim/lugar_folha';
import { Passagem } from '../src/sim/passagem';
import { dist, noMundo, planta, type Instancia } from './apoio/planta';
import { compilar } from './apoio/shader';

interface MalhaF { v: number[]; fo: number[]; c: string[]; tri: number; fr: number[]; frondes: number[][]; pivo: number[] }
const estilo = floraEstilo.meshes as unknown as Record<string, MalhaF>;
const NOMES = ['Samambaias_0', 'Samambaias_1', 'Samambaias_2'];

type V3 = [number, number, number];
const vert = (m: MalhaF, i: number): V3 => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];

describe('a malha da samambaia em grupos de frondes', () => {
  it('cada samambaia do estilo tem 4 grupos de 2 frondes vizinhas, com pivô na base e o centro de cada grupo', () => {
    for (const nome of NOMES) {
      const m = estilo[nome];
      expect(comFrondes(nome)).toBe(true);
      expect(m.fr.length).toBe(m.tri);
      expect(m.frondes.length).toBe(FRONDE_GRUPOS);
      expect(m.pivo).toEqual([0, 0.06, 0]);
      for (let g = 0; g < FRONDE_GRUPOS; g++) {
        const tris = m.fr.map((x, t) => (x === g ? t : -1)).filter((t) => t >= 0);
        expect(tris.length).toBe(m.tri / FRONDE_GRUPOS);
        // O centro é a média dos vértices do grupo, menos o pivô.
        const soma = [0, 0, 0];
        for (const t of tris) for (let k = 0; k < 3; k++) for (let e = 0; e < 3; e++) soma[e] += m.v[(t * 3 + k) * 3 + e];
        const n = tris.length * 3;
        expect(Math.abs(soma[0] / n - m.frondes[g][0])).toBeLessThan(2e-3);
        expect(Math.abs(soma[1] / n - 0.06 - m.frondes[g][1])).toBeLessThan(2e-3);
        expect(Math.abs(soma[2] / n - m.frondes[g][2])).toBeLessThan(2e-3);
        // Vizinhas: o meio da fronde, longe do pivô, fica no setor do grupo (< 83°; o
        // grupo do lado está a 90° e o oposto a 180°). O canto do cartão passa disso, e o pixel o recorta.
        const az = Math.atan2(m.frondes[g][2], m.frondes[g][0]);
        for (const t of tris) {
          for (let k = 0; k < 3; k++) {
            const [x, , z] = vert(m, t * 3 + k);
            if (abrirLugar(m.fo[t * 3 + k]).lado !== 0.5 || Math.hypot(x, z) < 0.15) continue;
            const d = Math.abs(((Math.atan2(z, x) - az + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
            expect(d).toBeLessThan(1.45);
          }
        }
      }
    }
  });

  it('o atributo aFronde repete o grupo nos 3 vértices do triângulo; a samambaia histórica leva zeros', () => {
    for (const nome of NOMES) {
      const m = estilo[nome];
      const a = atributoFronde(m).array as Float32Array;
      expect(a.length).toBe(m.c.length * 4);
      for (let t = 0; t < m.tri; t++) {
        const [mx, my, mz] = m.frondes[m.fr[t]];
        for (let k = 0; k < 3; k++) {
          const i = (t * 3 + k) * 4;
          expect([a[i], a[i + 1], a[i + 2], a[i + 3]].map((x) => Math.round(x * 1000) / 1000)).toEqual([mx, my, mz, 0.06]);
        }
      }
    }
    const historica = (floraJson.meshes as unknown as Record<string, MalhaF>).Samambaias_0;
    const z = atributoFronde(historica).array as Float32Array;
    expect(z.length).toBe(historica.c.length * 4);
    expect(z.every((x) => x === 0)).toBe(true);
  });
});

describe('o shader da samambaia', () => {
  const m = criarMateriaisFlora({
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem: criarUniformesPassagem(),
  });

  it('a samambaia gira o grupo pelo aFronde (com a dobra pela passagem só sem grupo)', () => {
    const vs = compilar(m.samambaia).vertexShader;
    expect(vs).toContain('attribute vec4 aFronde;');
    expect(vs).toContain('vec3 frondeGiro(vec4 fronde, vec3 base, mat3 rot)');
    expect(vs).toContain('transformed = girarFronde(transformed, aFronde, frondeGiro(aFronde, plantaBaseMundo, plantaRot), plantaRot);');
    expect(vs).toContain(FRONDE_GIRO.toFixed(3));
  });

  it.each([['samambaia', estilo.Samambaias_0], ['sub_bosque', estilo.Sub_bosque_0]] as const)('%s: na passagem do animal o grupo gira de verdade, sem esticar', (nome, malha) => {
    const i: Instancia = { pe: [3.2, 1.7, -2.4], giro: 0.7, lado: 1, alto: 1 }, p = new Passagem(), a = atributoFronde(malha as never);
    p.atualizar(1, i.pe[0] + 0.4, i.pe[2] + 0.2, true);
    const v = planta(nome, FORMAS_FLORA[nome])({ passada: p }), pivo = noMundo([0, malha.pivo[1], 0], i);
    let anda = 0;
    for (let k = 0; k < malha.c.length; k++) {
      const q = vert(malha, k), antes = noMundo(q, i), depois = v(q, [a.getX(k), a.getY(k), a.getZ(k), a.getW(k)], i);
      expect(Math.abs(dist(depois, pivo) - dist(antes, pivo))).toBeLessThan(2e-3);
      anda = Math.max(anda, dist(antes, depois));
    }
    expect(anda).toBeGreaterThan(0.2);
  });
});
