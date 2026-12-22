import * as THREE from 'three';

/** O que os testes dos remendos de material dividem: o shader que o `onBeforeCompile` devolve, sem WebGL. */

export interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}
type Fonte = Pick<ShaderFalso, 'vertexShader' | 'fragmentShader'>;

/** Só as âncoras que o material da água troca. */
export const FONTE_MINIMO_AGUA: Fonte = {
  vertexShader: '#include <common>\n#include <begin_vertex>',
  fragmentShader: '#include <common>\n#include <color_fragment>\n' +
    'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
};

/** Roda o `onBeforeCompile` do material sobre o fonte do three (o do Lambert, sem outro dado). */
export function compilar(mat: THREE.Material, fonte: Fonte = THREE.ShaderLib.lambert): ShaderFalso {
  const shader: ShaderFalso = { uniforms: {}, vertexShader: fonte.vertexShader, fragmentShader: fonte.fragmentShader };
  mat.onBeforeCompile(shader as never, null as never);
  return shader;
}

/** O começo de um desenho do material (`onBeforeRender`), sem renderer. */
export function quadro(mat: THREE.Material, malha?: THREE.Object3D): void {
  mat.onBeforeRender(null as never, null as never, null as never, null as never, (malha ?? null) as never, null as never);
}

/** Quantas vezes a agulha aparece no texto. */
export const contar = (texto: string, agulha: string): number => texto.split(agulha).length - 1;
