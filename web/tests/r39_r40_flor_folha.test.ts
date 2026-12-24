import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import floraJson from '../public/data/flora.json';
import { geometriaRasteira, GLSL_RASTEIRA_VENTO } from '../src/cenario_vivo_view';
import { TRI_GRUPO, TRI_HASTE, uvDasFolhas } from '../src/nervura_view';
import { GLSL_FLOR_VENTO } from '../src/sim/flor_vento';
import { GLSL_PASSAGEM, Passagem } from '../src/sim/passagem';
import { fasesNoTempo } from '../src/sim/vento_forte';
import { BRISAS_MAX, GLSL_VENTO_PORTE, GLSL_VENTO_TOPO, RAJADAS_MAX } from '../src/sim/vento_porte';
import { makeGeometry } from '../src/world';
import { Glsl, trecho } from './apoio/glsl';

type V3 = [number, number, number];

describe('R39 — o caule da flor rasteira', () => {
  const g = new Glsl(`${GLSL_VENTO_TOPO}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}${GLSL_FLOR_VENTO}
    vec3 alvo(vec3 position, vec3 pe, mat3 rasteiraRot, vec2 aRasteira, float aParte) {
      vec3 transformed = position;
      vec3 rasteiraBase = pe;
      ${trecho(GLSL_RASTEIRA_VENTO, 'float rasteiraH =', '#endif')}
      return pe + rasteiraRot * transformed;
    }`);
  const caule = (): V3[] => {
    const geo = geometriaRasteira(1), p = geo.getAttribute('position'), parte = geo.getAttribute('aParte');
    return Array.from({ length: p.count }, (_, i) => i).filter((i) => parte.getX(i) === 2).map((i) => [p.getX(i), p.getY(i), p.getZ(i)]);
  };

  it.each([[0.12, 0.05], [0.3, 0.09], [0.55, 0.14]])('flor a %f m, tamanho %f: o pé fica no chão e o alto anda com a cabeça, no vento forte', (topo, tam) => {
    const flor: V3 = [4, 2 + topo, -3], rot = [[tam, 0, 0], [0, tam * 0.5, 0], [0, 0, tam]];
    for (const [t, forca] of [[0, 0.2], [2.1, 1.4], [5.3, 2.4]]) {
      g.por({
        uVentoDir: [0.8, -0.6], uVentoBase: forca, uVentoTime: t, uForteFases: fasesNoTempo(t), uForteRef: [0, 0],
        uRajadas: [0.2, 0.9, 0.11, 0.04, ...Array(RAJADAS_MAX * 4 - 4).fill(0)], uBrisas: [0, 0, 1.2, 0.35, ...Array(BRISAS_MAX * 4 - 4).fill(0)],
        uSoproBaixo: Array(40).fill(0), uSopro: Array(8).fill(0),
        // Sem passada: o aceno (FL1) não entra.
        uPassagem: new Passagem().dados, uPassagemCaixa: new Passagem().caixa, uPassagemGrupos: new Passagem().grupos,
      });
      const em = (p: V3, parte: number): V3 => g.funcao('alvo')(p, flor, rot, [topo, 1], parte) as unknown as V3;
      const cabeca = em([0, 0, 0], 1);
      for (const p of caule()) {
        const [x, y, z] = em(p, 2);
        const eixo = p[1] < 0.5 ? [flor[0], 2, flor[2]] : cabeca;
        expect(y).toBeCloseTo(eixo[1], 4);
        expect(Math.hypot(x - eixo[0], z - eixo[2])).toBeLessThan(0.02);
        expect(Math.hypot(x - eixo[0], z - eixo[2])).toBeGreaterThan(0.005);
      }
    }
  });
});

describe('R40 — o uv das folhas largas', () => {
  const malhas = Object.entries((floraJson as unknown as { meshes: Record<string, { v: number[]; c: string[] }> }).meshes).filter(([n]) => n.startsWith('Sub_bosque_'));

  it('segue a malha: u cresce do pecíolo à ponta, e a borda fica nos lados', () => {
    expect(malhas.length).toBeGreaterThanOrEqual(3);
    for (const [nome, m] of malhas) {
      const p = makeGeometry({ v: m.v.slice(), n: [], c: m.c.slice(), i: [], tri: m.c.length / 3 }).getAttribute('position');
      const uv = uvDasFolhas(p.count)!;
      const ponto = (i: number): THREE.Vector3 => new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      for (let g = 0; g < p.count; g += TRI_GRUPO * 3) {
        for (let i = g; i < g + TRI_HASTE * 3; i++) expect(uv.getX(i), nome).toBe(0);
        for (let f = g + TRI_HASTE * 3; f < g + TRI_GRUPO * 3; f += 12) {
          // O mesmo ponto da malha leva sempre o mesmo uv, e pontos diferentes, uv diferentes.
          for (let a = f; a < f + 12; a++) for (let b = a + 1; b < f + 12; b++) {
            const junto = ponto(a).distanceTo(ponto(b)) < 1e-3;
            expect(uv.getX(a) === uv.getX(b) && uv.getY(a) === uv.getY(b), `${nome} ${a} ${b}`).toBe(junto);
          }
          const de = (u: number): THREE.Vector3 => ponto(Array.from({ length: 12 }, (_, k) => f + k).find((i) => Math.abs(uv.getX(i) - u) < 1e-6)!);
          const base = de(0), ponta = de(1), comprido = base.distanceTo(ponta);
          for (let i = f; i < f + 12; i++) {
            const ao = ponto(i).sub(base).dot(ponta.clone().sub(base)) / comprido ** 2;
            // O meio é erguido (a dobra da folha), então a projeção dele anda um pouco.
            expect(Math.abs(ao - uv.getX(i)), nome).toBeLessThan(0.09);
          }
        }
      }
    }
  });

  it('malha de outra ordem fica sem o desenho', () => {
    expect(uvDasFolhas(10)).toBeNull();
    expect(uvDasFolhas(0)).toBeNull();
  });
});
