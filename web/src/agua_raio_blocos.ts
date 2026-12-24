import * as THREE from 'three';
import { DISTANCIA_LONGE } from './controls';

/**
 * DO1 — RAIO DO REFLEXO POR BLOCO (guia em `docs/guias/agua.md#reflexo`; a imagem igual à do raio inteiro, em `e2e/agua_raio.spec.mjs`).
 *
 * O raio do reflexo por tela (A3) anda até 16 passos por pixel, e na água
 * aberta quase nenhum acerta. Aqui, um passe do tamanho da tela em blocos de
 * `LADO_BLOCO` px diz, para quatro trechos do raio, acima de que altura da
 * água nenhum raio que sai do bloco pode passar atrás da cena. O pixel lê isso
 * uma vez e pula os trechos livres; o acerto, a cor e a confiança são os mesmos.
 *
 * A conta: com a câmera olhando para baixo, o ponto do raio está na frente do
 * que o pixel mostra quando está mais alto que ele no mundo. Então basta a
 * maior altura visível em volta de cada amostra (`o` px adiante no raio, com a
 * folga da onda), menos o que o raio já subiu. O pixel confere que o raio dele
 * cabe na folga; se não cabe (rastro do animal), anda como antes.
 *
 * Só na câmera ortográfica: na perspectiva leve o rumo do raio muda na tela.
 */
export const LADO_BLOCO = 16;
/** A maior inclinação da onda que o bloco cobre; acima dela o pixel anda o raio inteiro. */
export const INCLINACAO_COBERTA = 0.075;
/** Folga (u) para o arredondamento do meio-float nos passes: até 64 u da referência ele erra no máximo 0,031 por passe. */
const FOLGA_ALTURA = 0.06;
/** Folga (px) do pixel fracionário, em volta do bloco. */
const FOLGA_PX = 3;
/** Altura de "nunca livre" e de "nada ali" (cabem em meio-float). */
const TETO = 1000;

export const blocosDoRaio = {
  uAguaBlocos: { value: 0 },
  tAguaBlocos: { value: null as THREE.Texture | null },
  /** Rumo do raio na água lisa, na tela (meia tela por u), e a folga nos dois eixos. */
  uAguaBlocoRumo: { value: new THREE.Vector4() },
  /** O mínimo que o raio sobe por u andada, e a altura de referência dos blocos (`alturaDeReferencia`). */
  uAguaBlocoSobe: { value: new THREE.Vector2() },
};

export const GLSL_BLOCOS_DO_RAIO = /* glsl */`
uniform float uAguaBlocos;
uniform highp sampler2D tAguaBlocos;
uniform vec4 uAguaBlocoRumo;
uniform vec2 uAguaBlocoSobe;
// Os quatro trechos do raio (4 passos cada) que passam na frente de tudo.
bvec4 aguaTrechosLivres(float altura, float sobe, vec2 rumo) {
  if (uAguaBlocos < 0.5 || sobe < uAguaBlocoSobe.x || any(greaterThan(abs(rumo - uAguaBlocoRumo.xy), uAguaBlocoRumo.zw))) return bvec4(false);
  return greaterThanEqual(vec4(altura - uAguaBlocoSobe.y), texelFetch(tAguaBlocos, ivec2(gl_FragCoord.xy) / ${LADO_BLOCO}, 0));
}
`;

/** O triângulo da tela sai do índice: `renderBufferDirect` não sobe o buffer de vértices. */
const VERTICE = /* glsl */`
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;

/** 1º: a maior altura do mundo em cada bloco da cópia da profundidade. */
const F_ALTURA = /* glsl */`
precision highp float;
uniform highp sampler2D tProf;
uniform vec4 uAltura;
out vec4 cor;
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy) * ${LADO_BLOCO}, fim = textureSize(tProf, 0) - 1;
  float m = -${TETO}.0;
  for (int j = 0; j < ${LADO_BLOCO}; j++) for (int i = 0; i < ${LADO_BLOCO}; i++) {
    ivec2 p = min(o + ivec2(i, j), fim);
    m = max(m, dot(uAltura, vec4(vec2(p) + 0.5, texelFetch(tProf, p, 0).x, 1.0)));
  }
  cor = vec4(m);
}`;

/** 2º: os mesmos blocos de 2 em 2 (à esquerda) e de 4 em 4 (à direita). */
const F_NIVEIS = /* glsl */`
precision highp float;
uniform highp sampler2D tAltura;
out vec4 cor;
void main() {
  ivec2 n = textureSize(tAltura, 0), p = ivec2(gl_FragCoord.xy);
  int meio = (n.x + 1) / 2, lado = p.x < meio ? 2 : 4;
  if (lado == 4) p.x -= meio;
  float m = -${TETO}.0;
  for (int j = 0; j < lado; j++) for (int i = 0; i < lado; i++) {
    ivec2 q = p * lado + ivec2(i, j);
    if (q.x < n.x && q.y < n.y) m = max(m, texelFetch(tAltura, q, 0).x);
  }
  cor = vec4(m);
}`;

/** 3º: por bloco e por trecho, a altura da água acima da qual o raio passa livre. */
const F_LIVRE = /* glsl */`
precision highp float;
uniform highp sampler2D tAltura, tNiveis;
uniform vec4 uRumoPx;
uniform vec3 uRaio;
out vec4 cor;
void main() {
  ivec2 n = textureSize(tAltura, 0);
  int meio = (n.x + 1) / 2;
  vec2 canto = floor(gl_FragCoord.xy) * ${LADO_BLOCO}.0;
  vec4 livre = vec4(-${TETO}.0);
  // -1 é o ponto de partida do raio; o resto, as amostras de aguaReflexoTela.
  for (int k = -1; k < 16; k++) {
    if (float(k) >= uRaio.x) break;
    float f = (float(k) + 1.0) / uRaio.x, t = uRaio.y * f * f + 0.04;
    vec2 a = canto + (uRumoPx.xy - uRumoPx.zw) * t - ${FOLGA_PX}.0, b = canto + ${LADO_BLOCO}.0 + (uRumoPx.xy + uRumoPx.zw) * t + ${FOLGA_PX}.0;
    float vao = max(b.x - a.x, b.y - a.y);
    int lado = vao <= ${2 * LADO_BLOCO}.0 ? 1 : vao <= ${4 * LADO_BLOCO}.0 ? 2 : 4;
    ivec2 fim = (n + lado - 1) / lado - 1;
    ivec2 i0 = max(ivec2(floor(a / float(lado * ${LADO_BLOCO}))), ivec2(0)), i1 = min(ivec2(floor(b / float(lado * ${LADO_BLOCO}))), fim);
    float m = -${TETO}.0;
    if (any(greaterThan(i1 - i0, ivec2(7)))) m = ${TETO}.0;
    else for (int y = i0.y; y <= i1.y; y++) for (int x = i0.x; x <= i1.x; x++)
      m = max(m, lado == 1 ? texelFetch(tAltura, ivec2(x, y), 0).x : texelFetch(tNiveis, ivec2(lado == 2 ? x : x + meio, y), 0).x);
    int q = max(k, 0) >> 2;
    livre[q] = max(livre[q], m - uRaio.z * t + ${FOLGA_ALTURA});
  }
  cor = livre;
}`;

function passe(fragmento: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTICE, fragmentShader: fragmento, uniforms,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
}

function alvo(formato: THREE.PixelFormat): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(1, 1, { format: formato, type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
  t.texture.minFilter = THREE.NearestFilter;
  t.texture.magFilter = THREE.NearestFilter;
  t.texture.generateMipmaps = false;
  return t;
}

/** A câmera do quadro, como a água a recebe (`atualizarCameraAgua`). */
export interface CameraDoRaio {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  direita: THREE.Vector3;
  cima: THREE.Vector3;
  meiaTela: THREE.Vector2;
  plano: THREE.Vector2;
  /** 0 = ortográfica. */
  olho: number;
}

/** O raio de `aguaReflexoTela`: passos, alcance (u) e a calma da onda no reflexo. */
export interface RaioDoReflexo {
  passos: number;
  alcance: number;
  calma: number;
}

/**
 * O raio refletido na água lisa e a folga dele, em u por u andada: `rumo` nos
 * eixos da tela, `sobe` no mundo. `null` quando a conta não vale (perspectiva,
 * câmera que não olha para baixo).
 */
export function rumoDoRaio(c: CameraDoRaio, calma: number): { rumo: [number, number]; folga: number; sobe: number } | null {
  if (c.olho > 0 || c.dir.y > -0.2) return null;
  const r = { x: c.dir.x, y: -c.dir.y, z: c.dir.z };
  const em = (e: THREE.Vector3): number => r.x * e.x + r.y * e.y + r.z * e.z;
  const folga = 2 * calma * INCLINACAO_COBERTA;
  const sobe = r.y - folga;
  return sobe > 0 ? { rumo: [em(c.direita), em(c.cima)], folga, sobe } : null;
}

/**
 * A altura de que os blocos guardam a diferença. O meio-float perde precisão longe do zero, e o alto da
 * montanha passa de 100 u: perto da cena, o erro fica dentro de `FOLGA_ALTURA`.
 */
export function alturaDeReferencia(c: CameraDoRaio): number {
  return c.pos.y + c.dir.y * DISTANCIA_LONGE;
}

/** A altura do mundo do que o pixel mostra: `x·px + y·py + z·profundidade + w`. */
export function alturaDoPixel(c: CameraDoRaio, w: number, h: number, saida = new THREE.Vector4()): THREE.Vector4 {
  const mx = c.direita.y * c.meiaTela.x, my = c.cima.y * c.meiaTela.y;
  return saida.set((2 * mx) / w, (2 * my) / h, c.dir.y * (c.plano.y - c.plano.x), c.pos.y - mx - my + c.dir.y * c.plano.x);
}

let recursos: {
  altura: THREE.WebGLRenderTarget; niveis: THREE.WebGLRenderTarget; livre: THREE.WebGLRenderTarget;
  mAltura: THREE.ShaderMaterial; mNiveis: THREE.ShaderMaterial; mLivre: THREE.ShaderMaterial;
  tela: THREE.Mesh; camera: THREE.Camera;
} | null = null;

function criar(): NonNullable<typeof recursos> {
  const altura = alvo(THREE.RedFormat), niveis = alvo(THREE.RedFormat), livre = alvo(THREE.RGBAFormat);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  return {
    altura, niveis, livre,
    mAltura: passe(F_ALTURA, { tProf: { value: null }, uAltura: { value: new THREE.Vector4() } }),
    mNiveis: passe(F_NIVEIS, { tAltura: { value: altura.texture } }),
    mLivre: passe(F_LIVRE, {
      tAltura: { value: altura.texture }, tNiveis: { value: niveis.texture },
      uRumoPx: { value: new THREE.Vector4() }, uRaio: { value: new THREE.Vector3() },
    }),
    tela: new THREE.Mesh(g), camera: new THREE.Camera(),
  };
}

/**
 * Faz os blocos do quadro a partir da profundidade já copiada (`w`×`h`) e liga
 * a leitura deles; sem o que a conta pede, desliga e o raio anda como antes.
 * Troca o alvo do desenho: quem chama religa o da cena.
 */
export function atualizarBlocosDoRaio(
  renderer: THREE.WebGLRenderer, prof: THREE.Texture, w: number, h: number, c: CameraDoRaio, raio: RaioDoReflexo,
): boolean {
  const b = blocosDoRaio;
  b.uAguaBlocos.value = 0;
  const r = rumoDoRaio(c, raio.calma);
  if (!r || raio.passos < 1 || raio.passos > 16) return false;
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return false;
  const f = (recursos ??= criar());
  const W = Math.ceil(w / LADO_BLOCO), H = Math.ceil(h / LADO_BLOCO);
  f.altura.setSize(W, H);
  f.niveis.setSize(Math.ceil(W / 2) + Math.ceil(W / 4), Math.ceil(H / 2));
  f.livre.setSize(W, H);
  const mx = c.meiaTela.x, my = c.meiaTela.y;
  b.uAguaBlocoRumo.value.set(r.rumo[0] / mx, r.rumo[1] / my, r.folga / mx, r.folga / my);
  const base = alturaDeReferencia(c);
  b.uAguaBlocoSobe.value.set(r.sobe, base);
  f.mAltura.uniforms.tProf.value = prof;
  alturaDoPixel(c, w, h, f.mAltura.uniforms.uAltura.value).w -= base;
  f.mLivre.uniforms.uRumoPx.value.copy(b.uAguaBlocoRumo.value).multiply(_px.set(w / 2, h / 2, w / 2, h / 2));
  f.mLivre.uniforms.uRaio.value.set(raio.passos, raio.alcance, r.sobe);
  for (const [para, material] of [[f.altura, f.mAltura], [f.niveis, f.mNiveis], [f.livre, f.mLivre]] as const) {
    renderer.setRenderTarget(para);
    // Direto, sem `render`: isto roda no meio do desenho da cena (`onBeforeRender` da água).
    renderer.renderBufferDirect(f.camera, null as unknown as THREE.Scene, f.tela.geometry, material, f.tela, null as unknown as THREE.GeometryGroup);
  }
  b.tAguaBlocos.value = f.livre.texture;
  b.uAguaBlocos.value = 1;
  return true;
}
const _px = new THREE.Vector4();
