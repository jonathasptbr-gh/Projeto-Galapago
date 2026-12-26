import * as THREE from 'three';
import { criarUniformesPassagem, makePlantaMaterial, type FormaPlanta } from '../../src/flora_vento';
import type { Passagem } from '../../src/sim/passagem';
import { fasesNoTempo } from '../../src/sim/vento_forte';
import { BRISAS_MAX, RAJADAS_MAX } from '../../src/sim/vento_porte';
import { Glsl, trecho } from './glsl';
import { compilar } from './shader';

/** O vértice de uma planta da flora no mundo, pelo texto do material (passagem, vento e sopro), sem GPU. */

export type V3 = [number, number, number];
const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2() }, force: { value: 0 } } as never;

export const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** O que move a planta: a passada do animal, o sopro do pulo (8 números) e o vento de fundo. */
export interface Empurra { passada?: Passagem; sopro?: readonly number[]; forca?: number }

/** Uma instância: o pé no mundo, o giro e as escalas (lado, altura). */
export interface Instancia { pe: V3; giro: number; lado: number; alto: number }

export const noMundo = (p: readonly number[], { pe, giro: a, lado: s, alto }: Instancia): V3 => [
  pe[0] + s * (p[0] * Math.cos(a) + p[2] * Math.sin(a)), pe[1] + alto * p[1], pe[2] + s * (p[2] * Math.cos(a) - p[0] * Math.sin(a))];

/** `(p, fronde, instancia)` → o ponto `p` da malha onde o shader o põe, com o `aFronde` dele. */
export function vertices(nome: string, forma: FormaPlanta, e: Empurra): (p: readonly number[], fronde: readonly number[], i: Instancia) => V3 {
  const vs = compilar(makePlantaMaterial(wind, criarUniformesPassagem(), nome, forma)).vertexShader;
  const g = new Glsl(`${vs.slice(0, vs.indexOf('#include <batching_pars_vertex>')).replace('attribute vec4 aFronde;', '')}
    vec3 alvo(vec3 position, vec4 aFronde, vec3 plantaBase, mat3 plantaRot) {
      vec3 transformed = position;
      vec3 plantaBaseMundo = plantaBase;
      ${trecho(vs, 'float plantaAltura =', 'vec3 plantaRepouso =')}
      vec3 plantaRepouso = plantaBase + plantaRot * transformed;
      ${vs.slice(vs.indexOf('\n', vs.indexOf('vec3 plantaRepouso =')), vs.indexOf('#endif', vs.indexOf('vec3 plantaM =')))}
      return plantaBase + plantaRot * transformed;
    }`);
  const lista = (n: number, a?: ArrayLike<number>): number[] => Array.from({ length: n }, (_, k) => a?.[k] ?? 0);
  const p = e.passada;
  g.por({
    uVentoDir: [0.8, -0.6], uVentoBase: e.forca ?? 0, uVentoTime: 1.3, uForteFases: fasesNoTempo(1.3), uForteRef: [0, 0],
    uRajadas: lista(RAJADAS_MAX * 4), uBrisas: lista(BRISAS_MAX * 4), uSoproBaixo: lista(40, e.sopro), uSopro: lista(8),
    uPassagem: lista(96, p?.dados), uPassagemCaixa: p ? [...p.caixa] : [0, 0, -1], uPassagemGrupos: lista(24, p?.grupos),
  });
  const alvo = g.funcao('alvo');
  return (q, fronde, { pe, giro: a, lado: s, alto }) => alvo([...q], [...fronde], pe,
    [[s * Math.cos(a), 0, -s * Math.sin(a)], [0, alto, 0], [s * Math.sin(a), 0, s * Math.cos(a)]]) as unknown as V3;
}
