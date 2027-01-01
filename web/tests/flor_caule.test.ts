import { describe, expect, it } from 'vitest';
import { geometriaRasteira, GLSL_RASTEIRA_VENTO } from '../src/rasteira_view';
import { GLSL_FLOR_VENTO } from '../src/sim/flor_vento';
import { GLSL_PASSAGEM, Passagem } from '../src/sim/passagem';
import { fasesNoTempo } from '../src/sim/vento_forte';
import { BRISAS_MAX, GLSL_VENTO_PORTE, GLSL_VENTO_TOPO, RAJADAS_MAX } from '../src/sim/vento_porte';
import { Glsl, trecho } from './apoio/glsl';

type V3 = [number, number, number];

describe('o caule da flor rasteira', () => {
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
