import type * as THREE from 'three';

type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * REMENDO DE SHADER ENCADEADO: o `onBeforeCompile` que o material já tinha
 * roda primeiro, com as âncoras ainda no texto, e a chave do programa carrega
 * a de antes mais `|sufixo`. Sem isso, dois materiais remendados em ordens
 * diferentes disputariam o mesmo programa em cache. A chave de antes é lida
 * uma vez, aqui: depois de um remendo de chave VIVA (que muda em jogo), não use.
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

/** Roda `antes` a cada desenho do material, seguido do `onBeforeRender` que ele já tinha. */
export function antesDeDesenhar(mat: THREE.Material, antes: (...args: Parameters<THREE.Material['onBeforeRender']>) => void): void {
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    antes(...args);
    anterior.apply(this, args);
  };
}

/**
 * Um define que segue uma chave, conferido já e a cada desenho: na troca o
 * material recompila (os `defines` entram na chave do programa) e `aoTrocar`
 * roda. `aoConferir` roda em toda conferência, para o estado que outro passe
 * possa ter mexido.
 */
export function defineDaChave(
  mat: THREE.Material,
  define: string,
  ligada: () => boolean,
  aviso: { aoConferir?: (ligada: boolean) => void; aoTrocar?: (ligada: boolean) => void } = {},
): void {
  const defines = (mat.defines ??= {}) as Record<string, string>;
  const conferir = (): void => {
    const quer = ligada();
    aviso.aoConferir?.(quer);
    if ((define in defines) === quer) return;
    if (quer) defines[define] = '';
    else delete defines[define];
    mat.needsUpdate = true;
    aviso.aoTrocar?.(quer);
  };
  conferir();
  antesDeDesenhar(mat, conferir);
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
