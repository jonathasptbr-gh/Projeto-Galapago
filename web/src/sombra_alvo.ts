import * as THREE from 'three';

/**
 * O ALVO DO MAPA DE SOMBRA: só a profundidade.
 *
 * O three exige uma cor em todo alvo (lê `alvo.texture` ao ligar e ao limpar),
 * e a do mapa ninguém lê: eram ~51 MB nas duas faixas de zoom. O alvo nasce
 * como o dele, em R8, e a cor sai do framebuffer antes do primeiro desenho.
 */

/**
 * O mapa que o three faria para o PCF (alvo, filtro e comparação), com a
 * profundidade em 16 bits (`OTIM.sombraD16`): metade da banda e da memória.
 */
export function novoMapaDaSombra(largura: number, altura: number, nome: string, invertida: boolean): THREE.WebGLRenderTarget {
  const alvo = new THREE.WebGLRenderTarget(largura, altura, { format: THREE.RedFormat });
  const prof = new THREE.DepthTexture(largura, altura, THREE.UnsignedShortType);
  prof.name = nome;
  prof.format = THREE.DepthFormat;
  prof.compareFunction = invertida ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
  prof.minFilter = THREE.LinearFilter;
  prof.magFilter = THREE.LinearFilter;
  alvo.depthTexture = prof;
  return alvo;
}

/** O framebuffer de cada alvo de que a cor já saiu: na volta do contexto ele é outro, e ela sai de novo. */
const semCor = new WeakMap<THREE.RenderTarget, WebGLFramebuffer>();

/**
 * Tira a cor do framebuffer de `alvo` e solta a memória dela. O three guarda a
 * lista de `drawBuffers` por framebuffer e não a refaz; o clear e o descarte da
 * cor passam a não ter efeito. Só para alvo de que ninguém lê a `texture`.
 */
export function tirarCorDoAlvo(renderer: THREE.WebGLRenderer, alvo: THREE.WebGLRenderTarget): void {
  const props = renderer.properties;
  // Sem framebuffer (alvo novo, ou o contexto voltou), o three o monta agora.
  renderer.initRenderTarget(alvo);
  const fb = (props.get(alvo) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer;
  if (fb === undefined || semCor.get(alvo) === fb) return;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  gl.drawBuffers([gl.NONE]);
  const cor = (props.get(alvo.texture) as { __webglTexture?: WebGLTexture }).__webglTexture;
  if (cor !== undefined) gl.deleteTexture(cor);
  semCor.set(alvo, fb);
  renderer.setRenderTarget(renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel());
}
