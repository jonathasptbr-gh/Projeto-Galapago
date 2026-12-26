import { describe, expect, it } from 'vitest';
import { FORMAS_F2 } from '../src/flora_detalhada';
import { FORMAS_FLORA, criarUniformesPassagem, type FormaPlanta } from '../src/flora_vento';
import { criarMaterialFruto } from '../src/frutos_view';
import type { FormaF2 } from '../src/sim/flora_f2';
import { codigoDaPlanta } from '../src/sim/tomba_planta';
import { Glsl } from './apoio/glsl';
import { comVento, declaracoes, dist, noMundo, planta, SEM_VENTO, type V3 } from './apoio/planta';
import { compilar } from './apoio/shader';

/** R21 e R2 — a planta baixa inclina em volta do pé, sem esticar, e o fruto anda com o galho. */

const PE: V3 = [3.2, 1.7, -2.4];
const PONTOS: V3[] = [[0, 0.02, 0], [0.1, 0.4, 0.05], [-0.3, 0.7, 0.2], [0.4, 1, -0.5], [0.9, 0.2, 0.1]];
const TEMPOS = [0, 1.3, 4.7], FORCAS = [0.2, 1.3, 2.4];

/** O vértice da planta no mundo, sem a passagem: giro `a`, largura `s`, altura `sy`. */
function daPlanta(nome: string, forma: FormaPlanta): (p: V3, a: number, s: number, sy: number, t: number, forca: number) => V3 {
  const v = planta(nome, forma);
  return (p, a, s, sy, t, forca) => v({ t, forca })(p, [0, 0, 0, 0], { pe: PE, giro: a, lado: s, alto: sy });
}
const noLugar = (p: V3, a: number, s: number, sy: number): V3 => noMundo(p, { pe: PE, giro: a, lado: s, alto: sy });

const FORMAS: Record<string, FormaPlanta> = { samambaia: FORMAS_FLORA.samambaia, sub_bosque: FORMAS_FLORA.sub_bosque, ...FORMAS_F2 };

describe('R21 — a planta inclina em volta do pé', () => {
  it.each(Object.keys(FORMAS))('%s: nenhum ponto muda de distância ao pé, e a ponta anda', (nome) => {
    const alvo = daPlanta(nome, FORMAS[nome]);
    let maior = 0;
    for (const t of TEMPOS) for (const forca of FORCAS) for (const [a, s, sy] of [[0.7, 1, 1], [2.9, 1.3, 1.15]]) {
      for (const p of PONTOS) {
        const antes = noLugar(p, a, s, sy), depois = alvo(p, a, s, sy, t, forca);
        expect(Math.abs(dist(depois, PE) - dist(antes, PE)), `${p}`).toBeLessThan(2e-4);
        maior = Math.max(maior, dist(antes, depois));
      }
    }
    expect(maior).toBeGreaterThan(0.03);
    expect(maior).toBeLessThan(0.6);
  });

  it('o lado de onde vem o vento sobe e o outro desce', () => {
    const alvo = daPlanta('f2-arbusto', FORMAS_F2.arbusto);
    const sobe = (p: V3): number => alvo(p, 0, 1, 1, 0, 2.4)[1] - noLugar(p, 0, 1, 1)[1];
    expect(sobe([-0.8, 0.3, 0.6])).toBeGreaterThan(0.01);
    expect(sobe([0.8, 0.3, -0.6])).toBeLessThan(-0.01);
  });
});

describe('R2 — o fruto da moita balança com ela', () => {
  const vs = compilar(criarMaterialFruto(SEM_VENTO, criarUniformesPassagem())).vertexShader;
  const g = new Glsl(declaracoes(vs));

  // A de vara (arbusto) gira por vara: `r53_varas`.
  it.each((Object.keys(FORMAS_F2) as FormaF2[]).filter((n) => n !== 'arbusto'))('%s: o fruto fica no mesmo ponto do galho', (nome) => {
    const planta = daPlanta(nome, FORMAS_F2[nome]);
    for (const t of TEMPOS) for (const forca of FORCAS) for (const [s, sy] of [[1, 1], [0.62, 0.7], [1.3, 1.42]]) {
      for (const p of PONTOS) {
        const antes = noLugar(p, 0.7, s, sy), galho = planta(p, 0.7, s, sy, t, forca);
        const d = comVento(g, t, forca).funcao('frutoDaPlanta')(antes, PE, codigoDaPlanta(nome, sy), [0, 0, 0]) as unknown as V3;
        expect(dist(galho, [antes[0] + d[0], antes[1] + d[1], antes[2] + d[2]]), `${p}`).toBeLessThan(1e-3);
      }
    }
  });
});
