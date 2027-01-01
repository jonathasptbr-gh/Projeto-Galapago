/**
 * CASCA DA BÉTULA (R21). A malha tem o fuste de uma cor só, clara; o desenho
 * (riscos deitados, manchas escuras e o pé gretado) nasce aqui, por pixel, na
 * posição da MALHA: contínuo de um segmento do tronco ao outro. Antes cada
 * segmento de ~1 u tinha uma cor inteira e o tronco lia como pedaços
 * emendados.
 *
 * De pé, o material é o mesmo de todos os troncos: a casca clara se reconhece
 * pela cor do vértice (nenhuma outra árvore passa de `CLARO`), sem atributo nem
 * programa a mais; a caída e a cortada têm o seu. O código roda antes da neve, que cai por cima.
 */
import * as THREE from 'three';
import { glslRuido } from './glsl_comum';
import { encadearRemendo, remendar } from './remendo';

/** Faixa do menor canal (linear) da cor do vértice em que a casca é a branca. */
export const CLARO: readonly [number, number] = [0.22, 0.28];

/**
 * De onde sai o lugar na casca: a posição, na de pé; na caída do mapa (R37), o comprimento do tronco está em x; a cortada e o toco
 * dela trazem em `aCasca` o lugar que o vértice tinha de pé, e o desenho não muda quando ela tomba.
 */
const LUGAR = { emPe: 'position', caida: 'position.yxz', cortada: 'aCasca' } as const;

export function aplicarCascaBetula(mat: THREE.Material, qual: keyof typeof LUGAR = 'emPe'): void {
  encadearRemendo(mat, qual === 'emPe' ? 'casca-betula' : `casca-betula-${qual}`, (shader) => remendar(shader, {
    verticeDecl: `${qual === 'cortada' ? 'attribute vec3 aCasca;\n' : ''}varying vec3 vCascaPos;\n`,
    vertice: [['#include <begin_vertex>', `#include <begin_vertex>\n      vCascaPos = ${LUGAR[qual]};`]],
    fragmentoDecl: `varying vec3 vCascaPos;
${glslRuido('ruidoCasca', 'hashCasca')}
`,
    fragmento: [['#include <color_fragment>', `#include <color_fragment>
      float cascaClara = smoothstep(${CLARO[0].toFixed(2)}, ${CLARO[1].toFixed(2)}, min(vColor.r, min(vColor.g, vColor.b)));
      if (cascaClara > 0.0) {
        // Em volta do tronco o ruído corre devagar, na altura depressa: marcas deitadas.
        vec2 cascaVolta = vCascaPos.xz * 2.6;
        float cascaTorta = vCascaPos.y + 0.12 * ruidoCasca(cascaVolta + 7.0);
        float cascaRisco = ruidoCasca(vec2(cascaVolta.x + cascaVolta.y * 1.7, cascaTorta * 19.0));
        float cascaMancha = ruidoCasca(vec2(cascaVolta.x * 1.3 - cascaVolta.y + 31.0, cascaTorta * 4.3));
        float cascaTom = ruidoCasca(vec2(cascaVolta.x - cascaVolta.y, vCascaPos.y * 0.9) + 53.0);
        // De longe o risco é menor que o pixel: some na média, sem piscar.
        float cascaPerto = 1.0 - smoothstep(0.02, 0.05, fwidth(vCascaPos.y));
        float cascaEscura = max(0.6 * smoothstep(0.62, 0.8, cascaRisco) * cascaPerto, 0.85 * smoothstep(0.7, 0.82, cascaMancha));
        float cascaPe = 0.8 * (1.0 - smoothstep(0.1, 1.9, vCascaPos.y + 1.1 * (cascaMancha - 0.5)));
        vec3 cascaCor = diffuseColor.rgb * mix(vec3(0.86, 0.84, 0.8), vec3(1.05), cascaTom);
        cascaCor = mix(cascaCor, vec3(0.045, 0.038, 0.032), cascaEscura);
        cascaCor = mix(cascaCor, vec3(0.1, 0.085, 0.07) * (0.7 + 0.6 * cascaRisco), cascaPe);
        diffuseColor.rgb = mix(diffuseColor.rgb, cascaCor, cascaClara);
      }`]],
  }));
}
