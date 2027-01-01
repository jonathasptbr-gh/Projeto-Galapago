/**
 * A LUZ DA FOLHA: a planta recebe a luz como a grama, que aponta quase toda para cima, e não folha a folha.
 *
 * Entra em `normal_fragment_maps`, depois de todas as contas da normal: um remendo na mesma âncora de
 * `aplicarCopaEsferica` rodaria antes dela (o último encadeado roda primeiro) e sairia invertido.
 */
import type * as THREE from 'three';
import { BOJO_NA_LUZ } from './folha_recortada';
import { encadearRemendo, remendar } from './remendo';

export interface LuzDaFolha {
  /** A malha guarda a normal da planta inteira, com a frente da folha virada para baixo: no verso o three a inverteria. */
  desfazFace?: boolean;
  /** A normal que aponta para o chão passa a apontar para o céu: a folha fina recebe luz dos dois lados. */
  reflete?: boolean;
  /** A folha recortada (`folha_recortada`) recebe a luz de uma folha curva. */
  bojo?: boolean;
  /** Quanto (0 a 1) a normal pende para cima. */
  cima: number;
  /** A folga (u) da sombra (`glslFolgaNaSombra`), mais ou menos o raio da planta. */
  folga?: number;
}

/**
 * Lê o mapa da sombra do sol `distancia` (u) mais perto dele: a planta fina não se apaga na própria sombra, e a da
 * árvore e a do vizinho, de mais longe, ficam. Entra depois de `shadowmap_vertex`.
 */
export const glslFolgaNaSombra = (distancia: string): string => `
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        // A 3ª linha da matriz é a profundidade da sombra por unidade de mundo (câmera ortográfica).
        vDirectionalShadowCoord[0].z -= ${distancia} * length(vec3(
          directionalShadowMatrix[0][0].z, directionalShadowMatrix[0][1].z, directionalShadowMatrix[0][2].z));
      #endif`;

export function aplicarLuzDaFolha(mat: THREE.Material, { desfazFace = false, reflete = false, bojo = false, cima, folga = 0 }: LuzDaFolha): void {
  encadearRemendo(mat, `luz-folha-${desfazFace ? 'd' : ''}${reflete ? 'r' : ''}${bojo ? 'b' : ''}${cima}-${folga}`, (shader) => remendar(shader, {
    vertice: folga > 0 ? [['#include <shadowmap_vertex>', `#include <shadowmap_vertex>${glslFolgaNaSombra(folga.toFixed(2))}`]] : [],
    fragmento: [['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 folhaCima = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
${desfazFace ? `        #ifdef DOUBLE_SIDED
          normal *= faceDirection;
        #endif
` : ''}${reflete ? '        normal -= 2.0 * min(dot(normal, folhaCima), 0.0) * folhaCima;\n' : ''}${bojo ? BOJO_NA_LUZ : ''}
        normal = normalize(mix(normal, folhaCima, ${cima.toFixed(2)}));
      }`]],
  }));
}
