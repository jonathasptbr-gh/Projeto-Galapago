/**
 * L15 (B28): a samambaia abre na passagem do animal em grupos de frondes que
 * giram INTEIROS pela base — sem a "lupa" da dobra por vértice do L13.
 * Prova a regra em várias malhas (sementes), instâncias (janelas, giro,
 * escala) e posições do animal: cada grupo é rígido (a distância de todo
 * vértice ao pivô e entre vértices do grupo fica), abre para longe do animal,
 * não se mexe longe dele e volta ao repouso.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { comFrondes, criarMateriaisFlora } from '../src/flora_detalhada';
import { atributoFronde, criarUniformesPassagem } from '../src/flora_vento';
import {
  FRONDE_GIRO,
  FRONDE_GRUPOS,
  giroDaFronde,
  verticeDaFronde,
  type InstanciaFronde,
  type V3,
} from '../src/sim/fronde';
import { Passagem, PASSAGEM_VIDA } from '../src/sim/passagem';
import floraEstilo from '../public/data/flora_estilo.json';
import floraJson from '../public/data/flora.json';

interface MalhaF { v: number[]; c: string[]; tri: number; fr: number[]; frondes: number[][]; pivo: number[] }
const estilo = floraEstilo.meshes as unknown as Record<string, MalhaF>;
const NOMES = ['Samambaias_0', 'Samambaias_1', 'Samambaias_2'];

/** Instância: base no mundo, giro em Y e escala (x, y, z) — as colunas de `comporGiroY`. */
function instancia(x: number, y: number, z: number, giro: number, s: V3): InstanciaFronde {
  const c = Math.cos(giro), sn = Math.sin(giro);
  return { base: [x, y, z], c0: [c * s[0], 0, -sn * s[0]], c1: [0, s[1], 0], c2: [sn * s[2], 0, c * s[2]] };
}
const mundo = (inst: InstanciaFronde, p: V3): V3 => [
  inst.base[0] + inst.c0[0] * p[0] + inst.c1[0] * p[1] + inst.c2[0] * p[2],
  inst.base[1] + inst.c0[1] * p[0] + inst.c1[1] * p[1] + inst.c2[1] * p[2],
  inst.base[2] + inst.c0[2] * p[0] + inst.c1[2] * p[1] + inst.c2[2] * p[2],
];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const vert = (m: MalhaF, i: number): V3 => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const centro = (m: MalhaF, g: number): V3 => m.frondes[g] as V3;

/** Janelas (posições longe da origem), giros e escalas do plano (0,55–1,13). */
const INSTANCIAS: InstanciaFronde[] = [
  instancia(157.2, 3.1, 205.6, 0.4, [1.13, 1.13, 1.13]),
  instancia(-812.5, 12.4, 33.9, 2.7, [0.55, 0.55, 0.55]),
  instancia(4021.7, -1.5, -2960.3, -1.9, [0.85, 0.85, 0.85]),
  instancia(64.0, 0.0, -18.25, 5.1, [1.0, 0.8, 1.0]),
];

/** O animal parado em (x, z) agora. */
function animalEm(x: number, z: number): Passagem {
  const p = new Passagem();
  p.atualizar(10, x, z, true);
  return p;
}
const emp = (p: Passagem) => (x: number, z: number) => p.empurraoEm(x, z);

describe('L15 — a malha da samambaia em grupos de frondes', () => {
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
        // Vizinhas: todo vértice longe do pivô fica no setor do grupo (< 83°; o
        // grupo do lado está a 90° e o oposto a 180°).
        const az = Math.atan2(m.frondes[g][2], m.frondes[g][0]);
        for (const t of tris) {
          for (let k = 0; k < 3; k++) {
            const [x, , z] = vert(m, t * 3 + k);
            if (Math.hypot(x, z) < 0.15) continue;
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

describe('L15 — cada grupo gira inteiro pela base', () => {
  it('rígido: a distância de cada vértice ao pivô e entre vértices do grupo fica (várias malhas, janelas e posições do animal)', () => {
    let girados = 0;
    let erro = 0;
    for (const nome of NOMES) {
      const m = estilo[nome];
      for (const inst of INSTANCIAS) {
        const pivo = mundo(inst, [0, 0.06, 0]);
        for (let g = 0; g < FRONDE_GRUPOS; g++) {
          // O animal sobre o meio do grupo, um pouco de lado e no pé da planta.
          const c = mundo(inst, centro(m, g));
          for (const [ax, az] of [[c[0] + 0.1, c[2] - 0.15], [pivo[0], pivo[2]], [c[0] * 0.5 + pivo[0] * 0.5 + 0.2, c[2] * 0.5 + pivo[2] * 0.5]]) {
            const w = giroDaFronde(inst, centro(m, g), 0.06, emp(animalEm(ax, az)));
            const ang = Math.hypot(...w);
            expect(ang).toBeLessThanOrEqual(FRONDE_GIRO + 1e-9);
            if (ang > 0.05) girados++;
            const antes: V3[] = [];
            const depois: V3[] = [];
            for (let t = 0; t < m.tri; t++) {
              if (m.fr[t] !== g) continue;
              for (let k = 0; k < 3; k++) {
                const p = vert(m, t * 3 + k);
                antes.push(mundo(inst, p));
                depois.push(mundo(inst, verticeDaFronde(inst, p, w, 0.06)));
              }
            }
            for (let i = 0; i < antes.length; i++) {
              const j = (i * 37 + 11) % antes.length;
              erro = Math.max(erro, Math.abs(dist(depois[i], pivo) - dist(antes[i], pivo)),
                Math.abs(dist(depois[i], depois[j]) - dist(antes[i], antes[j])));
            }
          }
        }
      }
    }
    expect(erro).toBeLessThan(1e-9);
    // A maior parte dos casos abre de verdade (não é rígido por estar parado).
    expect(girados).toBeGreaterThan(NOMES.length * INSTANCIAS.length * FRONDE_GRUPOS);
  });

  it('abre para longe do animal: o grupo tocado se afasta dele, e só o tocado', () => {
    for (const nome of NOMES) {
      const m = estilo[nome];
      for (const inst of INSTANCIAS) {
        for (let g = 0; g < FRONDE_GRUPOS; g++) {
          const cg = mundo(inst, centro(m, g));
          const pivo = mundo(inst, [0, 0.06, 0]);
          // O animal ao lado do grupo (perpendicular ao eixo dele), fora da touceira.
          const ex = cg[0] - pivo[0], ez = cg[2] - pivo[2], l = Math.hypot(ex, ez);
          const ax = cg[0] - (ez / l) * 0.25, az = cg[2] + (ex / l) * 0.25;
          const pass = animalEm(ax, az);
          const w = giroDaFronde(inst, centro(m, g), 0.06, emp(pass));
          expect(Math.hypot(...w)).toBeGreaterThan(0.2);
          // A ponta e o meio do grupo ficam mais longe do animal (no chão).
          for (const f of [1, 1.6]) {
            const p: V3 = [centro(m, g)[0] * f, centro(m, g)[1] * f + 0.06, centro(m, g)[2] * f];
            const a = mundo(inst, p);
            const b = mundo(inst, verticeDaFronde(inst, p, w, 0.06));
            expect(Math.hypot(b[0] - ax, b[2] - az)).toBeGreaterThan(Math.hypot(a[0] - ax, a[2] - az) + 0.03);
          }
          // O grupo do lado oposto da touceira não é tocado.
          const oposto = (g + 2) % FRONDE_GRUPOS;
          const co = mundo(inst, centro(m, oposto));
          if (Math.hypot(co[0] - ax, co[2] - az) > 1.05) {
            expect(Math.hypot(...giroDaFronde(inst, centro(m, oposto), 0.06, emp(pass)))).toBe(0);
          }
        }
      }
    }
  });

  it('o animal em cima do meio da fronde a deita para fora (as amostras dos dois lados não se anulam)', () => {
    for (const nome of NOMES) {
      const m = estilo[nome];
      for (const inst of INSTANCIAS) {
        for (let g = 0; g < FRONDE_GRUPOS; g++) {
          const c = mundo(inst, centro(m, g));
          const w = giroDaFronde(inst, centro(m, g), 0.06, emp(animalEm(c[0], c[2])));
          expect(Math.hypot(...w)).toBeGreaterThan(0.3);
          const ponta: V3 = [centro(m, g)[0] * 1.6, centro(m, g)[1] * 1.6 + 0.06, centro(m, g)[2] * 1.6];
          const a = mundo(inst, ponta);
          const b = mundo(inst, verticeDaFronde(inst, ponta, w, 0.06));
          expect(b[1]).toBeLessThan(a[1] - 0.1);
        }
      }
    }
  });

  it('volta ao repouso: o giro cai com a mola e some depois da vida da passada', () => {
    for (const nome of NOMES) {
      const m = estilo[nome];
      for (const inst of INSTANCIAS) {
        const g = 1;
        const c = mundo(inst, centro(m, g));
        const p = new Passagem();
        p.atualizar(10, c[0] + 0.1, c[2] + 0.1, true);
        const giro = () => Math.hypot(...giroDaFronde(inst, centro(m, g), 0.06, emp(p)));
        const agora = giro();
        expect(agora).toBeGreaterThan(0.2);
        // O animal saiu (pulou): a passada fica no histórico e envelhece.
        p.atualizar(10.6, c[0] + 5, c[2] + 5, false);
        expect(giro()).toBeLessThan(agora * 0.5);
        p.atualizar(10 + PASSAGEM_VIDA + 0.01, c[0] + 5, c[2] + 5, false);
        expect(giro()).toBe(0);
        // Sem giro, o vértice é o de repouso.
        const v = vert(m, 5);
        expect(verticeDaFronde(inst, v, [0, 0, 0], 0.06)).toEqual(v);
      }
    }
  });
});

describe('L15 — o shader da samambaia', () => {
  type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
  const compilar = (mat: THREE.Material): Shader => {
    const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(sh as never, null as never);
    return sh;
  };
  const m = criarMateriaisFlora({
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem: criarUniformesPassagem(),
  }, true);

  it('a samambaia gira o grupo pelo aFronde (com a dobra do L13 só sem grupo); taboa e sub-bosque não mudam', () => {
    const vs = compilar(m.samambaia).vertexShader;
    expect(vs).toContain('attribute vec4 aFronde;');
    expect(vs).toContain('vec3 frondeGiro(vec4 fronde, vec3 base, mat3 rot)');
    expect(vs).toContain('transformed = girarFronde(transformed, aFronde, frondeGiro(aFronde, plantaBaseMundo, plantaRot), plantaRot);');
    expect(vs).toContain(FRONDE_GIRO.toFixed(3));
    for (const outro of [m.taboa, m.subBosque]) {
      const v = compilar(outro).vertexShader;
      expect(v).not.toContain('aFronde');
      expect(v).toContain('passagemEm(plantaRepouso.xz)');
    }
  });
});
