import * as THREE from 'three';

/** O WebGLRenderer do three de verdade, sobre um WebGL2 que aceita tudo e não desenha: as pilhas, as listas e os ganchos são os dele. */
export function rendererSemGpu(largura = 90, altura = 180): THREE.WebGLRenderer {
  const fontes = new Map<object, string>();
  const respostas: Record<string, (...a: never[]) => unknown> = {
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: false, stencil: false }),
    getExtension: () => null,
    getSupportedExtensions: () => [],
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    isContextLost: () => false,
    getError: () => 0,
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    shaderSource: (s: object, texto: string) => { fontes.set(s, texto); },
    getShaderSource: (s: object) => fontes.get(s) ?? null,
    getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getShaderParameter: () => true,
    getProgramParameter: (_p: object, qual: string) => (qual === 'ACTIVE_UNIFORMS' || qual === 'ACTIVE_ATTRIBUTES' ? 0 : true),
    getAttribLocation: () => -1, getUniformLocation: () => null, getUniformBlockIndex: () => 0,
    getParameter: (qual: string) => (qual === 'VERSION' ? 'WebGL 2.0' : qual === 'SHADING_LANGUAGE_VERSION' ? 'WebGL GLSL ES 3.00'
      : qual === 'SCISSOR_BOX' || qual === 'VIEWPORT' ? [0, 0, largura, altura] : 16),
  };
  // A constante vale o próprio nome; o método sem resposta cria um objeto (`create*`) ou não faz nada.
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (alvo, nome) => {
      if (typeof nome !== 'string') return undefined;
      return (alvo[nome] ??= respostas[nome] ?? (/^[A-Z0-9_]+$/.test(nome) ? nome : nome.startsWith('create') ? () => ({}) : () => undefined));
    },
  });
  const canvas = Object.assign(new EventTarget(), { width: largura, height: altura, style: {}, getContext: () => gl });
  return new THREE.WebGLRenderer({ canvas: canvas as unknown as HTMLCanvasElement, context: gl as unknown as WebGLRenderingContext });
}
