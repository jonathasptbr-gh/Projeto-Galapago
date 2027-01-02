/**
 * CRESCER SÓ NA TELA: o corpo de quem voa alto aparece maior, e mais nada muda. O vértice se afasta do meio do corpo depois de ir ao espaço
 * da câmera, no material que desenha a imagem. A sombra tem outro material e sai do corpo de verdade; a luz e a sombra que ele recebe
 * também são lidas no lugar de verdade (`worldPosition`), porque o que o sombreia, ele mesmo incluído, não cresceu.
 */
import type * as THREE from 'three';
import { encadearRemendo } from '../remendo';

/** Quantas vezes maior, e em volta de que ponto (espaço da malha). */
export interface Crescer { readonly uCresce: { value: number }; readonly uCresceEm: { readonly value: THREE.Vector3 } }

/** A chave do `Crescer` na `userData` da malha: quem a desenha de novo o usa. */
export const MALHA_QUE_CRESCE = 'cresceNaTela';

export function crescerNaTela(material: THREE.Material, cresce: Crescer): void {
  encadearRemendo(material, 'cresce-na-tela', (s) => {
    Object.assign(s.uniforms, cresce);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCresce;\nuniform vec3 uCresceEm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec3 cresceEm = (modelViewMatrix * vec4(uCresceEm, 1.0)).xyz;
  mvPosition.xyz = cresceEm + (mvPosition.xyz - cresceEm) * uCresce;
  gl_Position = projectionMatrix * mvPosition;`);
  });
}
