import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarMicrofaunaView, geometriaDasFormas, materialDasFormas, poseDoPassaro, type MundoMicroView } from '../src/microfauna_view';
import { compilar } from './apoio/shader';
import { Glsl, trecho } from './apoio/glsl';

/** R28 — a asa do pássaro: braço e mão, ponta fina, e a dobra no punho. A conta é a do shader. */
type V = [number, number, number];
const geo = geometriaDasFormas();
const ler = (nome: string, i: number): number[] => {
  const a = geo.getAttribute(nome);
  return Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k));
};
/** Os vértices da asa esquerda (parte 3) e da direita (4). */
const daAsa = (p: number): number[] => Array.from({ length: geo.getAttribute('position').count }, (_, i) => i).filter((i) => ler('aParte', i)[0] === p);
const vs = compilar(materialDasFormas()).vertexShader;
const g = new Glsl(`attribute vec3 position; attribute vec3 normal;
  ${trecho(vs, '#include <common>', '#include <batching_pars_vertex>')}
  vec3 alvo() { vec3 microP; vec3 objectNormal = normal; ${trecho(vs, 'float lado = aParte', '} else if (aParte > 1.5')} return microP; }`);
const alvo = (i: number, pose: { asa: number; batida: number; mao: number }): V => g.por({
  position: ler('position', i), normal: ler('normal', i), aParte: ler('aParte', i)[0], aFechado: ler('aFechado', i), aOsso: ler('aOsso', i),
  aPose: [1, pose.asa, pose.batida, 0], aCorB: [0, 0, 0, pose.mao],
}).funcao<V>('alvo')();
const E = daAsa(3), D = daAsa(4);
const maxDe = (is: number[], k: (p: V) => number, pose = { asa: 1, batida: 0, mao: 0 }): V => is.map((i) => alvo(i, pose)).reduce((a, b) => (k(b) > k(a) ? b : a));

describe('R28 — a asa do pássaro', () => {
  it('termina numa ponta só, e afina do punho até ela', () => {
    const ps = E.map((i) => alvo(i, { asa: 1, batida: 0, mao: 0 }));
    const zs = ps.map((p) => p[2]), ponta = Math.max(...zs);
    // Um ponto só no fim da asa (o quadrado tinha dois, a 2 cm de malha um do outro).
    expect(new Set(ps.filter((p) => p[2] > ponta - 0.1).map((p) => p.map((v) => v.toFixed(4)).join())).size).toBe(1);
    const corda = (z: number): number => {
      const xs = ps.filter((p) => Math.abs(p[2] - z) < 0.05).map((p) => p[0]);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(corda(0.46)).toBeLessThan(corda(0.26) * 0.75);
    // A asa aberta de ponta a ponta é maior que o corpo (0,93), como a de um passarinho.
    expect(ponta * 2).toBeGreaterThan(1.2);
  });

  it('as duas asas são espelhadas em qualquer pose', () => {
    expect(D.length).toBe(E.length);
    for (const pose of [{ asa: 1, batida: 0.8, mao: -0.9 }, { asa: 1, batida: -0.6, mao: 0.1 }, { asa: 0.4, batida: 0.2, mao: -0.4 }, { asa: 0, batida: 0, mao: 0 }]) {
      const chave = (p: V, s: number): string => [p[0], p[1], p[2] * s].map((v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(5)).join();
      expect(D.map((i) => chave(alvo(i, pose), -1)).sort()).toEqual(E.map((i) => chave(alvo(i, pose), 1)).sort());
    }
  });

  it('batendo, a mão se estende na descida e se dobra na subida: a asa sobe mais curta', () => {
    let desce = { env: 0, n: 0 }, sobe = { env: 0, n: 0 };
    const pose = (t: number): { asa: number; batida: number; mao: number } => poseDoPassaro(t, 0.3, true, 1, false);
    for (let t = 0; t < 0.5; t += 1 / 240) {
      const p = pose(t), v = pose(t + 1e-4).batida - p.batida;
      // (o meio do curso, onde o braço anda mais)
      if (Math.abs(p.batida - 0.15) > 0.4) continue;
      const alvoDe = v < 0 ? desce : sobe;
      alvoDe.env += maxDe(E, (q) => q[2], p)[2];
      alvoDe.n++;
      if (v < 0) expect(p.mao).toBeGreaterThan(-0.2);
      else expect(p.mao).toBeLessThan(-0.4);
    }
    expect(desce.n).toBeGreaterThan(5);
    expect(sobe.n).toBeGreaterThan(5);
    expect(sobe.env / sobe.n).toBeLessThan((desce.env / desce.n) * 0.95);
  });

  it('a asa se desdobra e se recolhe aos poucos quando ele levanta voo e pousa', () => {
    const cena = new THREE.Scene(), v = criarMicrofaunaView(cena, 42);
    const mundo = { prof: () => 0, bioma: () => 'planicie', junco: () => null, altura: () => 0 } as MundoMicroView;
    v.chamar(0, 0, mundo);
    const id = [...v.sim.bichos.values()].find((b) => b.esp === 'passaro' && b.teste)!.id;
    const malha = cena.getObjectByName('microfauna-formas') as THREE.InstancedMesh, pose = malha.geometry.getAttribute('aPose');
    const asas: number[] = [];
    const quadro = (abala: boolean): void => {
      const b = v.sim.bichos.get(id)!;
      v.quadro(1 / 60, { x: 9, z: 9, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false }, { estacao: 0, noite: false, dias: 0, come: () => false, comFome: true },
        mundo, null, { abalos: abala ? [{ tipo: 'agua', x: b.x - 1, z: b.z }] : [] });
      for (const k of v.sim.bichos.keys()) if (k !== id) v.sim.bichos.delete(k);
      // (no quadro em que o anel se refaz há outros pássaros: o de teste é o mais perto de onde a sim o tem)
      const mat = new THREE.Matrix4();
      let asa = NaN, dMin = Infinity;
      for (let i = 0; i < malha.count; i++) {
        if (pose.getX(i) !== 1) continue;
        malha.getMatrixAt(i, mat);
        const d = Math.hypot(mat.elements[12] - b.x, mat.elements[14] - b.z);
        if (d < dMin) [dMin, asa] = [d, pose.getY(i)];
      }
      asas.push(asa);
    };
    for (let k = 0; k < 5; k++) quadro(false);
    asas.length = 0;
    quadro(true);
    for (let k = 0; k < 300; k++) quadro(false);
    expect(Math.max(...asas)).toBeGreaterThan(0.95);
    expect(asas.at(-1)).toBeLessThan(0.8);
    for (let k = 1; k < asas.length; k++) expect(Math.abs(asas[k] - asas[k - 1])).toBeLessThan(0.4);
  });

  it('fechada, a asa encosta no flanco e a ponta fica sobre a base da cauda', () => {
    const ps = E.map((i) => alvo(i, { asa: 0, batida: 0.7, mao: -0.9 }));
    const ponta = ps.reduce((a, b) => (b[0] < a[0] ? b : a));
    expect(ponta[0]).toBeLessThan(-0.4);
    expect(Math.abs(ponta[2])).toBeLessThan(0.06);
    for (const p of ps) {
      expect(Math.abs(p[2])).toBeLessThan(0.18);
      expect(p[1]).toBeGreaterThan(0.1);
    }
  });
});
