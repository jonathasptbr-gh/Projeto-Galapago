import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FORMAS_F2 } from '../src/flora_detalhada';
import { FORMAS_FLORA, criarUniformesPassagem, makePlantaMaterial, type FormaPlanta } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import type { FormaF2 } from '../src/sim/flora_f2';
import { codigoDaPlanta } from '../src/sim/tomba_planta';
import { fasesNoTempo } from '../src/sim/vento_forte';
import { BRISAS_MAX, RAJADAS_MAX } from '../src/sim/vento_porte';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

/** R21 e R2 — a planta baixa inclina em volta do pé, sem esticar, e o fruto anda com o galho. */

type V3 = [number, number, number];
const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2() }, force: { value: 0 } } as never;
const vagas = (n: number, ...v: number[]): number[] => [...v, ...Array(n * 4 - v.length).fill(0)];
const declaracoes = (vs: string): string => vs.slice(0, vs.indexOf('#include <batching_pars_vertex>'));
const comVento = (g: Glsl, t: number, forca: number): Glsl => g.por({
  uVentoDir: [0.8, -0.6], uVentoBase: forca, uVentoTime: t, uForteFases: fasesNoTempo(t), uForteRef: [0, 0],
  uRajadas: vagas(RAJADAS_MAX, 0.2, 0.9, 0.11, 0.04), uBrisas: vagas(BRISAS_MAX, 0, 0, 1.2, 0.35),
  uSoproBaixo: Array(40).fill(0), uSopro: Array(8).fill(0),
});

const PE: V3 = [3.2, 1.7, -2.4];
const PONTOS: V3[] = [[0, 0.02, 0], [0.1, 0.4, 0.05], [-0.3, 0.7, 0.2], [0.4, 1, -0.5], [0.9, 0.2, 0.1]];
const TEMPOS = [0, 1.3, 4.7], FORCAS = [0.2, 1.3, 2.4];

/** O vértice da planta no mundo (sem a passagem), pelo texto do material: giro `a`, largura `s`, altura `sy`. */
function daPlanta(nome: string, forma: FormaPlanta): (p: V3, a: number, s: number, sy: number, t: number, forca: number) => V3 {
  const vs = compilar(makePlantaMaterial(wind, criarUniformesPassagem(), nome, forma)).vertexShader;
  const g = new Glsl(`${declaracoes(vs)}
    vec3 alvo(vec3 position, vec3 plantaBase, mat3 plantaRot) {
      vec3 transformed = position;
      vec3 plantaBaseMundo = plantaBase;
      ${trecho(vs, 'float plantaAltura =', '// A passagem: cada')}
      ${trecho(vs, 'vec3 plantaM =', '#endif')}
      return plantaBase + plantaRot * transformed;
    }`);
  return (p, a, s, sy, t, forca) => comVento(g, t, forca).funcao('alvo')(p, PE,
    [[s * Math.cos(a), 0, -s * Math.sin(a)], [0, sy, 0], [s * Math.sin(a), 0, s * Math.cos(a)]]) as unknown as V3;
}
const noMundo = (p: V3, a: number, s: number, sy: number): V3 => [
  PE[0] + s * (p[0] * Math.cos(a) + p[2] * Math.sin(a)), PE[1] + sy * p[1], PE[2] + s * (p[2] * Math.cos(a) - p[0] * Math.sin(a))];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const FORMAS: Record<string, FormaPlanta> = { samambaia: FORMAS_FLORA.samambaia, sub_bosque: FORMAS_FLORA.sub_bosque, ...FORMAS_F2 };

describe('R21 — a planta inclina em volta do pé', () => {
  it.each(Object.keys(FORMAS))('%s: nenhum ponto muda de distância ao pé, e a ponta anda', (nome) => {
    const alvo = daPlanta(nome, FORMAS[nome]);
    let maior = 0;
    for (const t of TEMPOS) for (const forca of FORCAS) for (const [a, s, sy] of [[0.7, 1, 1], [2.9, 1.3, 1.15]]) {
      for (const p of PONTOS) {
        const antes = noMundo(p, a, s, sy), depois = alvo(p, a, s, sy, t, forca);
        expect(Math.abs(dist(depois, PE) - dist(antes, PE)), `${p}`).toBeLessThan(2e-4);
        maior = Math.max(maior, dist(antes, depois));
      }
    }
    expect(maior).toBeGreaterThan(0.03);
    expect(maior).toBeLessThan(0.6);
  });

  it('o lado de onde vem o vento sobe e o outro desce', () => {
    const alvo = daPlanta('f2-arbusto', FORMAS_F2.arbusto);
    const sobe = (p: V3): number => alvo(p, 0, 1, 1, 0, 2.4)[1] - noMundo(p, 0, 1, 1)[1];
    expect(sobe([-0.8, 0.3, 0.6])).toBeGreaterThan(0.01);
    expect(sobe([0.8, 0.3, -0.6])).toBeLessThan(-0.01);
  });
});

describe('R2 — o fruto da moita balança com ela', () => {
  const vs = compilar(criarMaterialFruto(wind, criarUniformesPassagem())).vertexShader;
  const g = new Glsl(declaracoes(vs));

  it.each(Object.keys(FORMAS_F2) as FormaF2[])('%s: o fruto fica no mesmo ponto do galho', (nome) => {
    const planta = daPlanta(nome, FORMAS_F2[nome]);
    for (const t of TEMPOS) for (const forca of FORCAS) for (const [s, sy] of [[1, 1], [0.62, 0.7], [1.3, 1.42]]) {
      for (const p of PONTOS) {
        const antes = noMundo(p, 0.7, s, sy), galho = planta(p, 0.7, s, sy, t, forca);
        const d = comVento(g, t, forca).funcao('frutoDaPlanta')(antes, PE, codigoDaPlanta(nome, sy)) as unknown as V3;
        expect(dist(galho, [antes[0] + d[0], antes[1] + d[1], antes[2] + d[2]]), `${p}`).toBeLessThan(1e-3);
      }
    }
  });
});
