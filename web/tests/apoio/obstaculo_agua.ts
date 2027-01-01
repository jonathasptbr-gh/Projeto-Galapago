import { MAX_OBSTACULOS_AGUA } from '../../src/agua_correnteza';
import { CHAVE_DO_TRACO } from '../../src/agua_traco';
import { Glsl, trecho } from './glsl';

/** A cápsula a→b (x, z, x, z) e o raio dela (o da ponta a). */
export type Seg = readonly [number, number, number, number, number];
const zeros = (n: number): number[] => Array(n).fill(0) as number[];

/** O laço dos obstáculos do fragmento `frag` com um só, na corrente `v` em +x: [espuma, inclinação x, z] no ponto e no instante; `traco`, a distância (u) que o último ponto dá ao traço. `ponta`: o raio na ponta b e a marca das duas. */
export function obstaculoNaAgua(frag: string, seg: Seg, forca = 1, v = 0.7, ponta: readonly [number, number, number] = [seg[4], 1, 1]): ((x: number, z: number, t?: number) => number[]) & { traco: () => number } {
  const g = new Glsl(`${trecho(frag, '#include <common>', '#include <color_fragment>')}
    vec3 alvo(vec2 dirF, float rio, float vel) {
      float espumaFluxo = 0.0, brava = 0.0, bravaBranco = 0.0; vec2 aguaRastroInclinacao = vec2(0.0); float aguaRastroPresenca = 0.0;
      aguaQuebraGuardada = -1.0;
      tracoObjeto = 1.0;
      for (int k = 0; k < 1; k++) {
        ${trecho(frag, 'vec4 sgO = uAguaObstSeg[k];', 'aguaEspumaLinha = max(aguaEspumaLinha, espumaFluxo')}
      return vec3(espumaFluxo, aguaRastroInclinacao);
    }`, ['BEIRA_VIVA', CHAVE_DO_TRACO]).por({
    uAguaObstSeg: [...seg.slice(0, 4), ...zeros((MAX_OBSTACULOS_AGUA - 1) * 4)],
    uAguaObstFlu: [forca, 0, v, seg[4], ...zeros((MAX_OBSTACULOS_AGUA - 1) * 4)],
    vTurvoAgua: 0, vMargemAgua: 9, vProfAgua: 9,
    uAguaObstPonta: [...ponta, ...zeros((MAX_OBSTACULOS_AGUA - 1) * 3)],
  });
  const ponto = (x: number, z: number, t = 3): number[] => g.por({ vAguaXZ: [x, z], uAguaTempo: t }).funcao<number[]>('alvo')([1, 0], v > 0 ? 1 : 0, v);
  return Object.assign(ponto, { traco: () => g.ler('tracoObjeto') as number });
}

/** A média da espuma num retângulo, em vários instantes (o ruído que a parte se compensa). */
export function espumaMedia(f: (x: number, z: number, t?: number) => number[], x0: number, x1: number, z0: number, z1: number): number {
  let s = 0, n = 0;
  for (const t of [0, 1.3, 47]) for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { s += f(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * j) / 12, t)[0]; n++; }
  return s / n;
}

/** B55: o tronco atravessado no rio espuma nas duas pontas, e a água atrás do meio dele e longe rio abaixo fica limpa. */
export function espumaDoTroncoAtravessado(frag: string): { meio: number; longe: number; pontas: number } {
  const f = obstaculoNaAgua(frag, [0, -2.5, 0, 2.5, 0.2]);
  return {
    meio: espumaMedia(f, 1.5, 9, -1, 1), longe: espumaMedia(f, 5, 12, -4, 4),
    pontas: Math.min(espumaMedia(f, 0.4, 1.4, 2, 2.8), espumaMedia(f, 0.4, 1.4, -2.8, -2)),
  };
}
