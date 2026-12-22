import type * as THREE from 'three';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * REMENDO DE SHADER ENCADEADO: o `onBeforeCompile` que o material já tinha
 * roda primeiro, com as âncoras ainda no texto, e a chave do programa carrega
 * a de antes mais `|sufixo`. Sem isso, dois materiais remendados em ordens
 * diferentes disputariam o mesmo programa em cache.
 */
export function encadearRemendo(
  mat: THREE.Material,
  sufixo: string,
  aplicar: (shader: Shader, renderer: THREE.WebGLRenderer) => void,
): void {
  const anterior = mat.onBeforeCompile;
  // Antes da troca: a chave padrão do three é o texto do próprio `onBeforeCompile`.
  const chaveAnterior = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    anterior.call(mat, shader, renderer);
    aplicar(shader, renderer);
  };
  mat.customProgramCacheKey = () => `${chaveAnterior}|${sufixo}`;
}

/** O que um remendo põe no shader: uniforms por referência, declarações no topo e trocas de âncora por código. */
export interface PecasRemendo {
  uniforms?: Record<string, THREE.IUniform>;
  verticeDecl?: string;
  vertice?: ReadonlyArray<readonly [ancora: string, codigo: string]>;
  fragmentoDecl?: string;
  fragmento?: ReadonlyArray<readonly [ancora: string, codigo: string]>;
}

/** Aplica as peças no shader. Âncora que não está no texto fica sem efeito. */
export function remendar(shader: Pick<Shader, 'uniforms' | 'vertexShader' | 'fragmentShader'>, p: PecasRemendo): void {
  Object.assign(shader.uniforms, p.uniforms);
  shader.vertexShader = (p.verticeDecl ?? '') + shader.vertexShader;
  for (const [ancora, codigo] of p.vertice ?? []) shader.vertexShader = shader.vertexShader.replace(ancora, codigo);
  shader.fragmentShader = (p.fragmentoDecl ?? '') + shader.fragmentShader;
  for (const [ancora, codigo] of p.fragmento ?? []) shader.fragmentShader = shader.fragmentShader.replace(ancora, codigo);
}
